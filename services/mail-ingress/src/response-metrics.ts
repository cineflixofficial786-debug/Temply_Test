import type { Pool } from 'pg';
import type { SMTPServer } from 'smtp-server';

export type SmtpFailureClass = 'temporary_failure' | 'permanent_failure';
type DailyCount = { responseDay: string; replyCode: number; responseCount: number };

export function smtpFailureClass(replyCode: number): SmtpFailureClass {
  if (replyCode >= 400 && replyCode <= 499) return 'temporary_failure';
  if (replyCode >= 500 && replyCode <= 599) return 'permanent_failure';
  throw new RangeError('SMTP metrics accept only 4xx and 5xx reply codes');
}

export class SmtpResponseAggregator {
  private readonly counts = new Map<string, DailyCount>();
  private flushing?: Promise<void>;
  private readonly timer: NodeJS.Timeout;
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
    this.timer = setInterval(() => { void this.flush(); }, 1_000);
    this.timer.unref();
  }

  record(replyCode: number) {
    if (replyCode < 400 || replyCode > 599) return;
    const responseDay = new Date().toISOString().slice(0, 10);
    const key = `${responseDay}:${replyCode}`;
    const current = this.counts.get(key);
    if (current) current.responseCount += 1;
    else this.counts.set(key, { responseDay, replyCode, responseCount: 1 });
  }

  async flush() {
    if (this.flushing) return this.flushing;
    if (!this.counts.size) return;
    const batch = [...this.counts.values()];
    this.counts.clear();
    this.flushing = this.persist(batch).catch(() => {
      for (const item of batch) {
        const key = `${item.responseDay}:${item.replyCode}`;
        const current = this.counts.get(key);
        if (current) current.responseCount += item.responseCount;
        else this.counts.set(key, item);
      }
      // Do not log the SMTP command, address, message, or database error.
      console.error('SMTP response counter persistence failed');
    }).finally(() => { this.flushing = undefined; });
    return this.flushing;
  }

  async close() {
    clearInterval(this.timer);
    await this.flush();
  }

  private async persist(batch: DailyCount[]) {
    const days = batch.map(({ responseDay }) => responseDay);
    const codes = batch.map(({ replyCode }) => replyCode);
    const counts = batch.map(({ responseCount }) => responseCount);
    await this.pool.query(`
      INSERT INTO smtp_response_daily (response_day, reply_code, result_class, response_count)
      SELECT item.response_day::date, item.reply_code::smallint,
             CASE WHEN item.reply_code BETWEEN 400 AND 499
                  THEN 'temporary_failure' ELSE 'permanent_failure' END,
             item.response_count::bigint
        FROM unnest($1::text[], $2::integer[], $3::bigint[]) AS item(response_day, reply_code, response_count)
      ON CONFLICT (response_day, reply_code, result_class)
      DO UPDATE SET response_count = smtp_response_daily.response_count + EXCLUDED.response_count
    `, [days, codes, counts]);
  }
}

type SendableConnection = { send: (code: number, ...args: unknown[]) => unknown };
const aggregators = new WeakMap<SMTPServer, SmtpResponseAggregator>();

export function instrumentSmtpResponses(server: SMTPServer, pool: Pool) {
  const aggregator = new SmtpResponseAggregator(pool);
  aggregators.set(server, aggregator);
  const connections = server.connections;
  const originalAdd = connections.add.bind(connections);
  connections.add = ((connection: SendableConnection) => {
    const send = connection.send.bind(connection);
    connection.send = (replyCode, ...args) => {
      aggregator.record(replyCode);
      return send(replyCode, ...args);
    };
    return originalAdd(connection as Parameters<typeof originalAdd>[0]);
  }) as typeof connections.add;
}

export async function flushSmtpResponseMetrics(server: SMTPServer) {
  await aggregators.get(server)?.flush();
}

export async function closeSmtpResponseMetrics(server: SMTPServer) {
  await aggregators.get(server)?.close();
}

import { Pool } from 'pg';
import { simpleParser } from 'mailparser';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 2_000,
  statement_timeout: 8_000, query_timeout: 9_000 });
const cleanTerminal = (value: string) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '�');
const cleanHeader = (value: string) => cleanTerminal(value).replace(/[\r\n]+/g, ' ');

try {
  const acknowledge = process.argv[2] === '--ack' ? process.argv[3] : undefined;
  if (process.argv.length > 2 && (!acknowledge || process.argv.length !== 4)) {
    throw new Error('Usage: operator-mail-cli.ts [--ack <alert-id>]');
  }
  if (acknowledge) {
    const result = await pool.query(`
      UPDATE operator_alerts SET acknowledged_at = statement_timestamp()
       WHERE id = $1::uuid AND acknowledged_at IS NULL
       RETURNING id
    `, [acknowledge]);
    if (!result.rowCount) throw new Error('Pending operator alert not found');
    console.log('Alert acknowledged');
  } else {
    const { rows } = await pool.query<{
      id: string; mailbox: string; received_at: Date; raw_mime: Buffer;
    }>(`
      SELECT a.id, m.mailbox, m.received_at, m.raw_mime
        FROM operator_alerts a JOIN operator_messages m ON m.id = a.operator_message_id
       WHERE a.acknowledged_at IS NULL
       ORDER BY a.emitted_at, a.id LIMIT 25
    `);
    if (!rows.length) console.log('No pending operator mail alerts');
    for (const row of rows) {
      const mail = await simpleParser(row.raw_mime);
      console.log(`\n--- ${row.mailbox}@temply.top | ${row.id} | ${row.received_at.toISOString()} ---`);
      console.log(`From: ${cleanHeader(mail.from?.text ?? '(no From header)')}`);
      console.log(`Subject: ${cleanHeader(mail.subject ?? '(no subject)')}`);
      console.log(`Attachments: ${mail.attachments.length}`);
      const body = mail.text ? cleanTerminal(mail.text).slice(0, 10_000) : '[No text/plain body; HTML omitted]';
      console.log(`\n${body}`);
    }
    if (rows.length) console.log('\nAcknowledge only after review: run this command with --ack and one alert ID.');
  }
} finally {
  await pool.end();
}

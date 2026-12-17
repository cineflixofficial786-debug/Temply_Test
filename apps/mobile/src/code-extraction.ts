export type CodeCandidate = { value: string; reason: string; priority: number };

export function findCodeCandidates(text: string, detected: string | null): CodeCandidate[] {
  const byValue = new Map<string, CodeCandidate>();
  const add = (value: string, reason: string, priority: number) => {
    const normalized = value.replace(/\D/g, '');
    if (normalized.length < 4 || normalized.length > 8) return;
    const previous = byValue.get(normalized);
    if (!previous || priority < previous.priority) byValue.set(normalized, { value: normalized, reason, priority });
  };
  if (detected) add(detected, 'Detected as this message’s verification code', 0);
  const context = /(?:code|verification|otp|passcode|security)\D{0,24}(\d(?:[\s-]?\d){3,7})/gi;
  for (const match of text.matchAll(context)) add(match[1], 'Appears beside a code-related word', 1);
  const numbers = /\b(\d(?:[\s-]?\d){3,7})\b/g;
  for (const match of text.matchAll(numbers)) add(match[1], 'Number found in the message', 2);
  return [...byValue.values()].sort((a, b) => a.priority - b.priority || a.value.localeCompare(b.value));
}

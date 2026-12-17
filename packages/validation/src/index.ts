export const localPartPatternSource = '^[a-z0-9]([a-z0-9_-]{0,62}[a-z0-9])?(?![\\s\\S])';
const localPartPattern = new RegExp(localPartPatternSource);

export function isLocalPart(value: string) {
  return localPartPattern.test(value);
}

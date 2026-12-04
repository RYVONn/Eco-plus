/** Every way the same Egyptian mobile number is commonly written, so 01012345678 finds +201012345678 and the other way round. */
export function phoneVariants(value: string): string[] {
  const digits = value.replace(/[\s\-()]/g, '');
  const match = /^(?:\+?20|0020|0)?(1[0-25]\d{8})$/.exec(digits);
  if (!match) return [value];
  const national = match[1];
  return [`0${national}`, `+20${national}`, `20${national}`, `0020${national}`];
}

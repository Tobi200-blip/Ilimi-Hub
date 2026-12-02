/**
 * Normalises a phone number to international format (+2348012345678).
 * Accepts 0801 234 5678, 234 801 234 5678, +234-801-234-5678 and other countries' +CC numbers.
 * Returns null if it doesn't look like a phone number.
 */
export function normalisePhone(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(cleaned)) return null;

  let digits = cleaned.startsWith("+") ? cleaned.slice(1) : cleaned;
  if (!cleaned.startsWith("+")) {
    if (digits.startsWith("00")) digits = digits.slice(2);
    else if (digits.startsWith("0")) digits = "234" + digits.slice(1);
    else if (digits.length === 10) digits = "234" + digits; // 8012345678
  }

  if (digits.startsWith("234") && digits.length !== 13) return null; // Nigerian numbers are 234 + 10 digits
  if (digits.length < 8 || digits.length > 15) return null;
  return "+" + digits;
}

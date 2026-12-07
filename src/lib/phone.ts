// A Bangladeshi mobile number, which the payment gateway needs. People type it in many
// ways ("01712-345678", "+880 1712 345678"); it is saved one way: 01712345678.
// No "server-only" here: the form shows the same example the server checks.
export const PHONE_EXAMPLE = "01712 345678";

export function normalisePhone(value: string): string | null {
  const digits = value.replace(/[\s-]/g, "").replace(/^\+?880/, "0");
  // 11 digits: 01, then the operator (3 to 9), then 8 more.
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}

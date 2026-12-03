import { createHmac, randomBytes, timingSafeEqual } from "crypto";

/**
 * ค่า state ของ ThaiD แบบลงลายมือชื่อ (HMAC) แทนการเทียบกับ cookie
 *
 * บนมือถือ แอป ThaiD มักเปิดลิงก์กลับในเบราว์เซอร์อื่น (เช่น เริ่มจาก Safari แต่กลับมาที่ Chrome)
 * ซึ่งไม่มี cookie ที่ตั้งไว้ตอนเริ่ม จึงตรวจจากลายมือชื่อและอายุของ state แทน
 */

export const THAID_STATE_MAX_AGE_MS = 15 * 60 * 1000;

const sign = (payload: string, secret: string) =>
  createHmac("sha256", secret).update(`thaid-state:${payload}`).digest("base64url");

export function createThaidState(secret: string, now = Date.now()): string {
  const payload = `${now.toString(36)}.${randomBytes(16).toString("base64url")}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyThaidState(
  state: string | null | undefined,
  secret: string | undefined,
  now = Date.now(),
): boolean {
  if (!state || !secret) return false;

  const parts = state.split(".");
  if (parts.length !== 3) return false;

  const [issuedAt, nonce, signature] = parts;
  const expected = Buffer.from(sign(`${issuedAt}.${nonce}`, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;

  const issuedAtMs = parseInt(issuedAt, 36);
  if (!Number.isFinite(issuedAtMs)) return false;
  const age = now - issuedAtMs;
  return age >= -60_000 && age <= THAID_STATE_MAX_AGE_MS;
}

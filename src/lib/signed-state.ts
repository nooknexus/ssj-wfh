import { createHmac, randomBytes, timingSafeEqual } from "crypto";

/**
 * ค่า state ของ OAuth แบบลงลายมือชื่อ (HMAC) แทนการเทียบกับ cookie
 *
 * บนมือถือ แอป SSO (ThaiD, LINE) มักเปิดลิงก์กลับในเบราว์เซอร์อื่น (เช่น เริ่มจาก Safari แต่กลับมาที่ Chrome)
 * ซึ่งไม่มี cookie ที่ตั้งไว้ตอนเริ่ม จึงตรวจจากลายมือชื่อ อายุ และ purpose ของ state แทน
 *
 * รูปแบบ: "<เวลาออก base36>.<ค่าสุ่ม>[.<data base64url>].<ลายมือชื่อ>"
 * purpose ถูกรวมในข้อความที่ลงลายมือชื่อ state ของงานหนึ่งจึงใช้กับอีกงานไม่ได้
 */

const CLOCK_SKEW_MS = 60_000;

const sign = (purpose: string, payload: string, secret: string) =>
  createHmac("sha256", secret).update(`${purpose}:${payload}`).digest("base64url");

const safeEqual = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

export function createSignedState({
  secret,
  purpose,
  data,
  now = Date.now(),
}: {
  secret: string;
  purpose: string;
  /** ข้อมูลที่ต้องการพกไปกับ state (ไม่เป็นความลับ แต่แก้ไขไม่ได้) */
  data?: string;
  now?: number;
}): string {
  const parts = [now.toString(36), randomBytes(16).toString("base64url")];
  if (data !== undefined) parts.push(Buffer.from(data, "utf-8").toString("base64url"));
  const payload = parts.join(".");
  return `${payload}.${sign(purpose, payload, secret)}`;
}

/** คืนข้อมูลใน state เมื่อถูกต้องและยังไม่หมดอายุ (data เป็น null ถ้าไม่ได้ใส่ไว้) ไม่ผ่านคืน null */
export function readSignedState({
  state,
  secret,
  purpose,
  maxAgeMs,
  now = Date.now(),
}: {
  state: string | null | undefined;
  secret: string | undefined;
  purpose: string;
  maxAgeMs: number;
  now?: number;
}): { data: string | null } | null {
  if (!state || !secret) return null;

  const parts = state.split(".");
  if (parts.length !== 3 && parts.length !== 4) return null;

  const signature = parts.pop()!;
  const payload = parts.join(".");
  if (!safeEqual(sign(purpose, payload, secret), signature)) return null;

  const issuedAtMs = parseInt(parts[0], 36);
  if (!Number.isFinite(issuedAtMs)) return null;
  const age = now - issuedAtMs;
  if (age < -CLOCK_SKEW_MS || age > maxAgeMs) return null;

  return { data: parts[2] === undefined ? null : Buffer.from(parts[2], "base64url").toString("utf-8") };
}

/** ค่า nonce ที่ผูกกับ state (คำนวณซ้ำได้ฝั่ง server จึงไม่ต้องเก็บ) */
export const deriveNonce = (state: string, secret: string, purpose: string) =>
  createHmac("sha256", secret).update(`${purpose}:nonce:${state}`).digest("base64url");

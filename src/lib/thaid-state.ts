import { createSignedState, readSignedState } from "@/lib/signed-state";

/**
 * ค่า state ของ ThaiD แบบลงลายมือชื่อ ตรวจได้แม้แอป ThaiD เปิดลิงก์กลับในเบราว์เซอร์อื่นที่ไม่มี cookie
 * (รายละเอียดใน signed-state.ts)
 */

export const THAID_STATE_MAX_AGE_MS = 15 * 60 * 1000;

const PURPOSE = "thaid-state";

export const createThaidState = (secret: string, now = Date.now()): string =>
  createSignedState({ secret, purpose: PURPOSE, now });

export const verifyThaidState = (
  state: string | null | undefined,
  secret: string | undefined,
  now = Date.now(),
): boolean => readSignedState({ state, secret, purpose: PURPOSE, maxAgeMs: THAID_STATE_MAX_AGE_MS, now }) !== null;

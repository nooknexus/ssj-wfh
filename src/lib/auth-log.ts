/**
 * บันทึกเหตุการณ์การล็อกอินลง log ของ server พร้อมเวลาไทย
 * ตัวอย่าง: "[auth] 2026-12-03 08:05:12 ThaiD sign-in failed: ..."
 * ค้นได้ด้วย grep "\[auth\]"
 */
import { formatLogTime, serverLog, type LogLevel } from "./server-log";

export const formatAuthLogTime = formatLogTime;

export function authLog(level: LogLevel, message: string, detail?: unknown) {
  serverLog("auth", level, message, detail);
}

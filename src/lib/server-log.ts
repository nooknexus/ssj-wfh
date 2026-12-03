/**
 * log ของ server พร้อมป้ายกำกับและเวลาไทย
 * ตัวอย่าง: "[cron] 2026-12-03 09:00:01 check-in reminder: sent to 12 users"
 * ค้นได้ด้วย grep "\[cron\]" หรือ grep "\[moph-alert\]"
 */

export type LogLevel = "info" | "warn" | "error";

export const formatLogTime = (date: Date = new Date()): string =>
  date.toLocaleString("sv-SE", { timeZone: "Asia/Bangkok", hour12: false });

export function serverLog(tag: string, level: LogLevel, message: string, detail?: unknown) {
  const line = `[${tag}] ${formatLogTime()} ${message}`;
  const details = detail === undefined ? [] : [detail instanceof Error ? detail.message : detail];
  if (level === "error") {
    console.error(line, ...details);
  } else if (level === "warn") {
    console.warn(line, ...details);
  } else {
    console.log(line, ...details);
  }
}

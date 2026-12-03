/**
 * บันทึกเหตุการณ์การล็อกอินลง log ของ server พร้อมเวลาไทย
 * ตัวอย่าง: "[auth] 2026-12-03 08:05:12 ThaiD sign-in failed: ..."
 * ค้นได้ด้วย grep "\[auth\]"
 */

export const formatAuthLogTime = (date: Date = new Date()): string =>
  date.toLocaleString("sv-SE", { timeZone: "Asia/Bangkok", hour12: false });

export function authLog(level: "info" | "warn" | "error", message: string, detail?: unknown) {
  const line = `[auth] ${formatAuthLogTime()} ${message}`;
  const details = detail === undefined ? [] : [detail instanceof Error ? detail.message : detail];
  if (level === "error") {
    console.error(line, ...details);
  } else if (level === "warn") {
    console.warn(line, ...details);
  } else {
    console.log(line, ...details);
  }
}

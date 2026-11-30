/**
 * เข้างานเหลื่อมเวลา: เวลาเริ่มงานรายคนตามช่วงวันที่มีผล (ตาราง work_schedules)
 * คนที่ไม่มีรอบในวันนั้นใช้เวลาเริ่มงานกลาง (working_time) ตามเดิม
 */

export const DEFAULT_START_TIME_SLOTS = ["07:30", "08:00", "08:30", "09:00", "09:30"];

export type WorkScheduleSpan = {
  user_id: number;
  start_time: string;
  effective_from: Date;
  /** วันสิ้นสุด (รวมวันนั้น) null = ไม่มีกำหนด */
  effective_to: Date | null;
};

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isValidStartTime = (value: string): boolean => TIME_PATTERN.test(value);

/** แปลงค่า "07:30,08:00" จากตั้งค่าระบบเป็นรายการรอบเวลา (ไม่ซ้ำ เรียงตามเวลา) ค่าว่างหรือผิดรูปแบบใช้ค่าเริ่มต้น */
export const parseStartTimeSlots = (value: string | null | undefined): string[] => {
  const slots = [...new Set((value ?? "").split(",").map((slot) => slot.trim()).filter(isValidStartTime))].sort();
  return slots.length ? slots : [...DEFAULT_START_TIME_SLOTS];
};

/** เลขวันแบบ YYYYMMDD ตามเวลาท้องถิ่น (คอลัมน์ DATE ที่อ่านจากฐานข้อมูลเป็นเที่ยงคืน UTC ซึ่งยังเป็นวันเดียวกันในเวลาไทย) */
export const toDayKey = (date: Date): number =>
  date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();

export const scheduleCoversDay = (schedule: Pick<WorkScheduleSpan, "effective_from" | "effective_to">, date: Date): boolean => {
  const key = toDayKey(date);
  return toDayKey(schedule.effective_from) <= key && (schedule.effective_to == null || key <= toDayKey(schedule.effective_to));
};

/** รอบเวลาของผู้ใช้ที่มีผลในวันนั้น (ถ้าข้อมูลซ้อนกัน ใช้รอบที่เริ่มมีผลล่าสุด) */
export const findScheduleOn = <T extends WorkScheduleSpan>(
  schedules: readonly T[],
  userId: number,
  date: Date,
): T | undefined =>
  schedules
    .filter((schedule) => schedule.user_id === userId && scheduleCoversDay(schedule, date))
    .sort((a, b) => toDayKey(b.effective_from) - toDayKey(a.effective_from))[0];

/** ฟังก์ชันหาเวลาเริ่มงานของผู้ใช้ในวันใดก็ได้ จากรอบที่โหลดมาแล้ว */
export const createStartTimeResolver = (schedules: readonly WorkScheduleSpan[], defaultTime: string) =>
  (userId: number, date: Date): string => findScheduleOn(schedules, userId, date)?.start_time ?? defaultTime;

export type StartTimeResolver = ReturnType<typeof createStartTimeResolver>;

type ExistingSchedule = { id: number; effective_from: Date; effective_to: Date | null };

export type SchedulePlan =
  | { error: string }
  | {
      /** รอบเดิมที่ยังไม่มีวันสิ้นสุดและเริ่มก่อนรอบใหม่: ปิดให้สิ้นสุดวันก่อนรอบใหม่ */
      close: { id: number; effectiveTo: Date } | null;
    };

const dayBefore = (date: Date): Date => {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, 12);
  return result;
};

/**
 * ตรวจการเพิ่มรอบใหม่ของผู้ใช้หนึ่งคน
 * - รอบเดิมที่ไม่มีวันสิ้นสุดและเริ่มก่อนรอบใหม่ จะถูกปิดอัตโนมัติ (สิ้นสุดวันก่อนรอบใหม่)
 * - ช่วงวันที่ซ้อนกับรอบอื่นนอกจากนั้น ไม่ให้บันทึก
 */
export const planNewSchedule = (
  existing: readonly ExistingSchedule[],
  next: { effectiveFrom: Date; effectiveTo: Date | null },
): SchedulePlan => {
  const fromKey = toDayKey(next.effectiveFrom);
  const toKey = next.effectiveTo ? toDayKey(next.effectiveTo) : Number.POSITIVE_INFINITY;
  if (toKey < fromKey) return { error: "วันสิ้นสุดต้องไม่ก่อนวันเริ่มมีผล" };

  const openEnded = existing.find(
    (schedule) => schedule.effective_to == null && toDayKey(schedule.effective_from) < fromKey,
  );
  const close = openEnded ? { id: openEnded.id, effectiveTo: dayBefore(next.effectiveFrom) } : null;

  const overlaps = existing.some((schedule) => {
    const otherFrom = toDayKey(schedule.effective_from);
    const otherTo =
      schedule.id === close?.id
        ? toDayKey(close.effectiveTo)
        : schedule.effective_to
          ? toDayKey(schedule.effective_to)
          : Number.POSITIVE_INFINITY;
    return otherFrom <= toKey && fromKey <= otherTo;
  });
  if (overlaps) return { error: "ช่วงวันที่ซ้อนกับรอบเวลาอื่นของผู้ใช้นี้ กรุณาแก้ไขรอบเดิมก่อน" };

  return { close };
};

import type { Prisma, PrismaClient } from "@prisma/client";
import { endOfDay, startOfDay } from "date-fns";
import { createStartTimeResolver, type StartTimeResolver } from "@/lib/work-schedule";

type Db = Pick<PrismaClient, "systemSetting" | "workSchedule">;

export const DEFAULT_WORKING_TIME = "08:30";

/** เวลาเริ่มงานกลางของหน่วยงาน (ใช้กับคนที่ไม่มีรอบเหลื่อมเวลา) */
export const getDefaultWorkingTime = async (db: Pick<PrismaClient, "systemSetting">): Promise<string> =>
  (await db.systemSetting.findUnique({ where: { setting_key: "working_time" } }))?.setting_value || DEFAULT_WORKING_TIME;

/**
 * โหลดรอบเวลาที่คาบเกี่ยวช่วงวันที่ แล้วคืนฟังก์ชันหาเวลาเริ่มงานของผู้ใช้ในแต่ละวัน
 * การคำนวณยึดรอบที่มีผลในวันนั้นเสมอ ไม่ขึ้นกับสวิตช์ "อนุญาตให้เข้างานเหลื่อมเวลา" (สวิตช์ซ่อนแค่หน้าจัดการ)
 */
export const loadStartTimeResolver = async (
  db: Db,
  params: { from: Date; to: Date; user?: Prisma.UserWhereInput; userId?: number },
): Promise<StartTimeResolver> => {
  const [defaultTime, schedules] = await Promise.all([
    getDefaultWorkingTime(db),
    db.workSchedule.findMany({
      where: {
        effective_from: { lte: endOfDay(params.to) },
        OR: [{ effective_to: null }, { effective_to: { gte: startOfDay(params.from) } }],
        ...(params.userId != null ? { user_id: params.userId } : {}),
        ...(params.user ? { user: params.user } : {}),
      },
      select: { user_id: true, start_time: true, effective_from: true, effective_to: true },
    }),
  ]);
  return createStartTimeResolver(schedules, defaultTime);
};

/** เวลาเริ่มงานของผู้ใช้หนึ่งคนในวันนั้น */
export const resolveStartTime = async (db: Db, userId: number, date: Date): Promise<string> =>
  (await loadStartTimeResolver(db, { from: date, to: date, userId }))(userId, date);

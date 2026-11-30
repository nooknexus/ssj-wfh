import { z } from "zod";
import { TRPCError } from "@trpc/server";
import type { PrismaClient } from "@prisma/client";
import { createTRPCRouter, roleProcedure } from "../trpc";
import { HR_ROLES, WORK_SCHEDULE_VIEW_ROLES, hasAnyRole, resolveAttendanceReportScope } from "@/lib/roles";
import { normalizeToNoon } from "@/lib/attendance-exception";
import { parseStartTimeSlots, planNewSchedule, scheduleCoversDay, toDayKey } from "@/lib/work-schedule";
import { getDefaultWorkingTime } from "../services/work-schedule";

/** วันที่จากฟอร์มแบบ "YYYY-MM-DD" */
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ไม่ถูกต้อง");

/** เก็บเป็นเที่ยงวันเวลาท้องถิ่น เพื่อให้คอลัมน์ DATE ได้วันเดียวกับที่เลือก */
const parseDay = (value: string): Date => {
  const [year, month, day] = value.split("-").map(Number);
  return normalizeToNoon(new Date(year, month - 1, day));
};

const settingValue = async (db: Pick<PrismaClient, "systemSetting">, key: string) =>
  (await db.systemSetting.findUnique({ where: { setting_key: key } }))?.setting_value;

const assertFlexibleHoursEnabled = async (db: Pick<PrismaClient, "systemSetting">) => {
  if ((await settingValue(db, "allow_flexible_hours")) !== "true") {
    throw new TRPCError({ code: "FORBIDDEN", message: "ยังไม่ได้เปิดการเข้างานเหลื่อมเวลาในหน้าตั้งค่าระบบ" });
  }
};

export const workScheduleRouter = createTRPCRouter({
  // รายชื่อพร้อมรอบปัจจุบันและประวัติ (หัวหน้างานเห็นเฉพาะกลุ่มงานตัวเอง แบบอ่านอย่างเดียว)
  list: roleProcedure(WORK_SCHEDULE_VIEW_ROLES)
    .input(z.object({ departmentId: z.number().int().positive().optional(), search: z.string().trim().optional() }))
    .query(async ({ ctx, input }) => {
      const currentUser = await ctx.db.user.findUnique({
        where: { id: Number(ctx.session.user.id) },
        select: { department_id: true },
      });
      const scope = resolveAttendanceReportScope({
        roles: ctx.session.user.roles,
        ownDepartmentId: currentUser?.department_id,
        requestedDepartmentId: input.departmentId,
      });
      if ("error" in scope) throw new TRPCError({ code: "FORBIDDEN", message: scope.error });

      const search = input.search?.trim();
      const [users, defaultTime, slotsSetting] = await Promise.all([
        ctx.db.user.findMany({
          where: {
            status: "active",
            ...(scope.departmentId ? { department_id: scope.departmentId } : {}),
            ...(search ? { OR: [{ name_th: { contains: search } }, { position: { contains: search } }] } : {}),
          },
          select: {
            id: true,
            title_th: true,
            name_th: true,
            name_eng: true,
            position: true,
            department: { select: { id: true, name: true } },
            work_schedules: {
              select: {
                id: true,
                user_id: true,
                start_time: true,
                effective_from: true,
                effective_to: true,
                note: true,
                created_at: true,
                creator: { select: { title_th: true, name_th: true } },
              },
              orderBy: { effective_from: "desc" },
            },
          },
          orderBy: { name_th: "asc" },
        }),
        getDefaultWorkingTime(ctx.db),
        settingValue(ctx.db, "flexible_start_slots"),
      ]);

      const today = new Date();
      return {
        canManage: hasAnyRole(ctx.session.user.roles, HR_ROLES),
        defaultTime,
        slots: parseStartTimeSlots(slotsSetting),
        users: users.map(({ work_schedules, ...user }) => ({
          ...user,
          current: work_schedules.find((schedule) => scheduleCoversDay(schedule, today)) ?? null,
          schedules: work_schedules,
        })),
      };
    }),

  // กำหนดรอบใหม่ (รอบเดิมที่ไม่มีวันสิ้นสุดจะถูกปิดให้วันก่อนรอบใหม่ ตั้งย้อนหลังได้)
  create: roleProcedure(HR_ROLES)
    .input(
      z.object({
        userId: z.number().int().positive(),
        startTime: z.string(),
        effectiveFrom: dateString,
        effectiveTo: dateString.nullable().optional(),
        note: z.string().trim().max(255).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await assertFlexibleHoursEnabled(ctx.db);
      const slots = parseStartTimeSlots(await settingValue(ctx.db, "flexible_start_slots"));
      if (!slots.includes(input.startTime)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "เวลาเริ่มงานต้องเป็นรอบที่กำหนดในหน้าตั้งค่าระบบ" });
      }

      const user = await ctx.db.user.findUnique({ where: { id: input.userId }, select: { id: true } });
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "ไม่พบผู้ใช้งาน" });

      const effectiveFrom = parseDay(input.effectiveFrom);
      const effectiveTo = input.effectiveTo ? parseDay(input.effectiveTo) : null;
      const existing = await ctx.db.workSchedule.findMany({
        where: { user_id: input.userId },
        select: { id: true, effective_from: true, effective_to: true },
      });
      const plan = planNewSchedule(existing, { effectiveFrom, effectiveTo });
      if ("error" in plan) throw new TRPCError({ code: "BAD_REQUEST", message: plan.error });

      return ctx.db.$transaction(async (tx) => {
        if (plan.close) {
          await tx.workSchedule.update({ where: { id: plan.close.id }, data: { effective_to: plan.close.effectiveTo } });
        }
        return tx.workSchedule.create({
          data: {
            user_id: input.userId,
            start_time: input.startTime,
            effective_from: effectiveFrom,
            effective_to: effectiveTo,
            note: input.note || null,
            created_by: Number(ctx.session.user.id),
          },
        });
      });
    }),

  // สิ้นสุดรอบ: หลังวันสิ้นสุดกลับไปใช้เวลาเริ่มงานกลาง
  end: roleProcedure(HR_ROLES)
    .input(z.object({ id: z.number().int().positive(), effectiveTo: dateString }))
    .mutation(async ({ ctx, input }) => {
      await assertFlexibleHoursEnabled(ctx.db);
      const schedule = await ctx.db.workSchedule.findUnique({ where: { id: input.id } });
      if (!schedule) throw new TRPCError({ code: "NOT_FOUND", message: "ไม่พบรอบเวลานี้" });

      const effectiveTo = parseDay(input.effectiveTo);
      if (toDayKey(effectiveTo) < toDayKey(schedule.effective_from)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "วันสิ้นสุดต้องไม่ก่อนวันเริ่มมีผล" });
      }
      if (schedule.effective_to && toDayKey(effectiveTo) > toDayKey(schedule.effective_to)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "สิ้นสุดรอบได้เฉพาะวันก่อนวันสิ้นสุดเดิม" });
      }
      return ctx.db.workSchedule.update({ where: { id: schedule.id }, data: { effective_to: effectiveTo } });
    }),

  // ลบรอบที่บันทึกผิด (เหมือนไม่เคยมีรอบนี้ รายงานย้อนหลังกลับไปใช้เวลาเริ่มงานกลาง)
  delete: roleProcedure(HR_ROLES)
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await assertFlexibleHoursEnabled(ctx.db);
      const schedule = await ctx.db.workSchedule.findUnique({ where: { id: input.id }, select: { id: true } });
      if (!schedule) throw new TRPCError({ code: "NOT_FOUND", message: "ไม่พบรอบเวลานี้" });
      await ctx.db.workSchedule.delete({ where: { id: schedule.id } });
      return { success: true };
    }),
});

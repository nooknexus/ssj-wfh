import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure, roleProcedure } from "../trpc";
import { ASSIGNABLE_ROLES, USER_MANAGER_ROLES, canManageAccount, validateRoleChange } from "@/lib/roles";
import { authLog } from "@/lib/auth-log";
import { isLineLoginEnabled } from "../services/line-account";

export const userRouter = createTRPCRouter({
  // รายชื่อผู้ใช้แบบเต็ม (รวม email/roles) สำหรับหน้าจัดการผู้ใช้งาน
  getAll: roleProcedure(USER_MANAGER_ROLES)
    .input(
      z.object({
        search: z.string().trim().optional(),
      }).optional(),
    )
    .query(async ({ ctx, input }) => {
      const search = input?.search?.trim();

      return ctx.db.user.findMany({
        where: {
          OR: search
            ? [
                { name_th: { contains: search } },
                { name_eng: { contains: search } },
                { position: { contains: search } },
                { hname: { contains: search } },
                { username: { contains: search } },
              ]
            : undefined,
        },
        select: {
          id: true,
          username: true,
          name_th: true,
          name_eng: true,
          title_th: true,
          position: true,
          hname: true,
          email: true,
          status: true,
          line_linked_at: true,
          roles: { select: { role: true } },
          department_id: true,
          created_at: true,
          department: {
            select: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: [
          { status: "asc" },
          { created_at: "desc" },
        ],
      });
    }),
  // ข้อมูลบัญชีของผู้ใช้ปัจจุบัน (หน้าตั้งค่าบัญชี)
  getMyAccount: protectedProcedure.query(async ({ ctx }) => {
    const user = await ctx.db.user.findUnique({
      where: { id: Number(ctx.session.user.id) },
      select: {
        title_th: true,
        name_th: true,
        name_eng: true,
        email: true,
        position: true,
        hname: true,
        status: true,
        created_at: true,
        department: { select: { name: true } },
        roles: { select: { role: true } },
      },
    });
    if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "ไม่พบผู้ใช้งาน" });
    return user;
  }),
  // สถานะการเชื่อมบัญชี LINE ของผู้ใช้ปัจจุบัน (หน้าตั้งค่าบัญชี)
  getMyLineLink: protectedProcedure.query(async ({ ctx }) => {
    const [enabled, user] = await Promise.all([
      isLineLoginEnabled(ctx.db),
      ctx.db.user.findUnique({
        where: { id: Number(ctx.session.user.id) },
        select: { line_linked_at: true, line_user_id: true },
      }),
    ]);
    return {
      enabled,
      linked: Boolean(user?.line_user_id),
      linkedAt: user?.line_linked_at ?? null,
    };
  }),
  // ผู้ใช้ยกเลิกการเชื่อม LINE ของตัวเอง (ทำได้เสมอ แม้ปิดการเข้าสู่ระบบด้วย LINE อยู่)
  unlinkMyLine: protectedProcedure.mutation(async ({ ctx }) => {
    const userId = Number(ctx.session.user.id);
    await ctx.db.user.update({ where: { id: userId }, data: { line_user_id: null, line_linked_at: null } });
    authLog("info", `LINE unlinked by user ${userId}`);
    return { success: true };
  }),
  // ผู้ดูแล HR / IT ยกเลิกการเชื่อม LINE ให้ผู้อื่น (เช่น เปลี่ยนบัญชี LINE หรือเครื่องหาย)
  unlinkLine: roleProcedure(USER_MANAGER_ROLES)
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const user = await ctx.db.user.findUnique({ where: { id: input.id }, select: { id: true } });
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "ไม่พบผู้ใช้งาน" });
      await ctx.db.user.update({ where: { id: input.id }, data: { line_user_id: null, line_linked_at: null } });
      authLog("info", `LINE unlinked for user ${input.id} by admin ${ctx.session.user.id}`);
      return { success: true };
    }),
  // รายชื่อผู้ใช้ที่ active สำหรับ dropdown มอบหมายงาน คืนเฉพาะข้อมูลที่ใช้แสดงผล
  listAssignable: protectedProcedure.query(async ({ ctx }) => {
    return ctx.db.user.findMany({
      where: { status: "active" },
      select: {
        id: true,
        title_th: true,
        name_th: true,
        name_eng: true,
        position: true,
        department: { select: { id: true, name: true } },
      },
      orderBy: { name_th: "asc" },
    });
  }),
  updateStatus: roleProcedure(USER_MANAGER_ROLES)
    .input(
      z.object({
        id: z.number(),
        status: z.enum(["active", "inactive", "pending"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      // hradmin แก้สถานะบัญชีของผู้ดูแลระบบสูงสุด/ผู้ดูแล IT ไม่ได้
      const targetRoles = await ctx.db.userRole.findMany({ where: { user_id: input.id }, select: { role: true } });
      if (!canManageAccount(ctx.session.user.roles, targetRoles.map((item) => item.role))) {
        throw new TRPCError({ code: "FORBIDDEN", message: "ไม่มีสิทธิ์แก้สถานะบัญชีของผู้ดูแลระบบ" });
      }
      return ctx.db.user.update({
        where: { id: input.id },
        data: {
          status: input.status,
        },
      });
    }),
  updateDepartment: roleProcedure(USER_MANAGER_ROLES)
    .input(
      z.object({
        userId: z.number(),
        departmentId: z.number().nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.db.user.update({
        where: { id: input.userId },
        data: {
          department_id: input.departmentId,
        },
      });
    }),
  setRoles: roleProcedure(USER_MANAGER_ROLES)
    .input(
      z.object({
        userId: z.number(),
        roles: z.array(z.enum(ASSIGNABLE_ROLES)),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const nextRoles = [...new Set(input.roles)];
      const [currentRoles, superadminCount] = await Promise.all([
        ctx.db.userRole.findMany({ where: { user_id: input.userId }, select: { role: true } }),
        ctx.db.userRole.count({ where: { role: "superadmin" } }),
      ]);

      const error = validateRoleChange({
        actorRoles: ctx.session.user.roles,
        targetCurrentRoles: currentRoles.map((item) => item.role),
        nextRoles,
        superadminCount,
      });
      if (error) {
        throw new TRPCError({ code: "FORBIDDEN", message: error });
      }

      await ctx.db.$transaction([
        ctx.db.userRole.deleteMany({ where: { user_id: input.userId } }),
        ctx.db.userRole.createMany({
          data: nextRoles.map((role) => ({ user_id: input.userId, role })),
        }),
      ]);
      return { roles: nextRoles };
    }),
});

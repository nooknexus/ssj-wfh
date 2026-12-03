import { createTRPCRouter, protectedProcedure, publicProcedure, roleProcedure } from "../trpc";
import { SYSTEM_ADMIN_ROLES } from "@/lib/roles";
import { z } from "zod";
import { APP_CONFIG } from "@/lib/constants";
import { DEFAULT_START_TIME_SLOTS } from "@/lib/work-schedule";

export const systemSettingRouter = createTRPCRouter({
  getAll: protectedProcedure.query(async ({ ctx }) => {
    const settings = await ctx.db.systemSetting.findMany();
    const settingsMap = settings.reduce((acc, setting) => {
      acc[setting.setting_key] = setting.setting_value;
      return acc;
    }, {} as Record<string, string>);

    // Define defaults for known modules
    const defaults: Record<string, string> = {
      module_attendance: "true",
      module_leave: "true",
      module_meeting: "true",
      module_document: "true",
      allow_registration: "true",
      sys_name: APP_CONFIG.name,
      moph_alert_checkin_enabled: "true",
      moph_alert_checkout_enabled: "true",
      moph_alert_reminder_enabled: "true",
      moph_alert_checkin_reminder_enabled: "true",
      office_radius: "100",
      working_time: "08:30",
      afternoon_start_time: "13:00",
      office_lat: "16.8173716",
      office_lng: "100.2584649",
      allow_manual_location: "true",
      require_checkout_tasks: "true",
      require_office_radius: "false",
      allow_flexible_hours: "false",
      allow_line_login: "false",
      flexible_start_slots: DEFAULT_START_TIME_SLOTS.join(","),
    };

    return { ...defaults, ...settingsMap };
  }),

  getPublicSettings: publicProcedure.query(async ({ ctx }) => {
    const settings = await ctx.db.systemSetting.findMany({
      where: {
        setting_key: {
          in: ["sys_name", "org_name", "sys_description", "allow_line_login"]
        }
      }
    });
    
    const settingsMap = settings.reduce((acc, setting) => {
      acc[setting.setting_key] = setting.setting_value;
      return acc;
    }, {} as Record<string, string>);

    const defaults: Record<string, string> = {
      sys_name: APP_CONFIG.name,
    };

    return { ...defaults, ...settingsMap };
  }),

  update: roleProcedure(SYSTEM_ADMIN_ROLES)
    .input(z.object({ settings: z.record(z.string(), z.string()) }))
    .mutation(async ({ ctx, input }) => {
      const { settings } = input;

      const updates = Object.entries(settings).map(([key, value]) => {
        return ctx.db.systemSetting.upsert({
          where: { setting_key: key },
          update: { setting_value: value },
          create: { setting_key: key, setting_value: value },
        });
      });

      await Promise.all(updates);
      return { success: true };
    }),
});

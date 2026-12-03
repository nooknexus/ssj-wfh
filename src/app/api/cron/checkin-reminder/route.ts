import { NextResponse } from "next/server";
import { endOfDay, isWeekend, startOfDay } from "date-fns";
import { db } from "@/server/db";
import { sendMophAlert, getCheckInReminderFlexMessage } from "@/lib/moph-alert";
import { selectCheckInReminderCids } from "@/lib/checkin-reminder";
import { getThaiHolidaysForRange, isHoliday } from "@/server/utils/holidays";
import { serverLog } from "@/lib/server-log";

const log = (level: "info" | "warn" | "error", message: string, detail?: unknown) =>
  serverLog("cron", level, `check-in reminder: ${message}`, detail);

// API สำหรับให้ Cron Job ภายนอกยิงเข้ามา (เช่น ตั้งเวลา 09:00 น. ของทุกวันทำการ)
// เพิ่ม ?dryRun=1 เพื่อดูว่าจะส่งถึงกี่คน โดยไม่ส่งจริง
export async function GET(request: Request) {
  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  // ตรวจสอบ Authorization Token: ถ้ายังไม่ได้ตั้ง CRON_SECRET ให้ปฏิเสธทุกคำขอ (กันกรณี "Bearer undefined")
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    log("warn", secret ? "rejected: wrong or missing Authorization header" : "rejected: CRON_SECRET is not set in .env");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const enabledSetting = await db.systemSetting.findUnique({
      where: { setting_key: "moph_alert_checkin_reminder_enabled" },
    });
    if (enabledSetting && enabledSetting.setting_value !== "true") {
      log("info", "skipped: switched off in system settings");
      return NextResponse.json({ success: true, message: "Check-in reminder is disabled in system settings." });
    }

    const today = new Date();
    // กันกรณี cron ตั้งรวมวันหยุด: เสาร์-อาทิตย์และวันหยุดนักขัตฤกษ์ไม่ต้องเตือน
    if (isWeekend(today) || isHoliday(today, await getThaiHolidaysForRange(today, today))) {
      log("info", "skipped: today is not a working day");
      return NextResponse.json({ success: true, notified_count: 0, message: "Today is not a working day." });
    }

    const start = startOfDay(today);
    const end = endOfDay(today);
    const [users, records, leaves, exceptions] = await Promise.all([
      db.user.findMany({ where: { status: "active" }, select: { id: true, username: true } }),
      db.attendanceRecord.findMany({ where: { date: { gte: start, lte: end } }, select: { user_id: true } }),
      db.leaveRequest.findMany({
        where: { step2_status: "approved", start_date: { lte: end }, end_date: { gte: start } },
        select: { user_id: true },
      }),
      db.attendanceException.findMany({
        where: { status: "approved", date: { gte: start, lte: end } },
        select: { user_id: true, period: true },
      }),
    ]);

    const cids = selectCheckInReminderCids({
      users,
      checkedInUserIds: records.map((record) => record.user_id),
      onLeaveUserIds: leaves.flatMap((leave) => (leave.user_id == null ? [] : [leave.user_id])),
      exceptions,
    });

    if (dryRun) {
      log("info", `dry run: would send to ${cids.length} of ${users.length} active users`);
      return NextResponse.json({ success: true, dry_run: true, notified_count: cids.length, active_users: users.length });
    }

    let alertSent = true;
    if (cids.length > 0) {
      log("info", `sending to ${cids.length} of ${users.length} active users`);
      alertSent = await sendMophAlert({
        cid: cids,
        messages: [getCheckInReminderFlexMessage()],
        message_title: "แจ้งเตือน: คุณยังไม่ได้ลงเวลาเข้างาน",
        message_html: "<div><strong>ประกาศแจ้งเตือน: คุณยังไม่ได้ลงเวลาเข้างาน (Check-in)</strong></div>",
        message_text: "คุณยังไม่ได้ลงเวลาเข้างาน (Check-in) สำหรับวันนี้ กรุณาเข้าไปลงเวลาในระบบ หากลาหรือไปราชการ กรุณาแจ้งที่แผนงานล่วงหน้ารายสัปดาห์",
        message_type: "HPT",
      });
      if (!alertSent) log("error", "MOPH Alert did not accept the message (see [moph-alert] line above)");
    } else {
      log("info", `nobody to remind (${users.length} active users)`);
    }

    return NextResponse.json({ success: alertSent, alert_sent: alertSent, notified_count: cids.length, message: "Check-in reminders executed" });
  } catch (error) {
    log("error", "failed", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

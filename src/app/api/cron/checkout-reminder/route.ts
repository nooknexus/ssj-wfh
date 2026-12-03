import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { sendMophAlert, getCheckOutReminderFlexMessage } from "@/lib/moph-alert";
import { skipsCheckoutReminder } from "@/lib/attendance-exception";
import { findApprovedExceptionForDay } from "@/server/services/attendance-exception";
import { serverLog } from "@/lib/server-log";

const log = (level: "info" | "warn" | "error", message: string, detail?: unknown) =>
  serverLog("cron", level, `checkout reminder: ${message}`, detail);

// API สำหรับให้ Cron Job ภายนอกยิงเข้ามา (เช่น ตั้งเวลา 17:00 น. ของทุกวันทำการ)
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
    // ตรวจสอบว่าระบบแจ้งเตือนถูกปิดไว้หรือไม่
    const reminderEnabledSetting = await db.systemSetting.findUnique({
      where: { setting_key: "moph_alert_reminder_enabled" }
    });
    const isReminderAlertEnabled = reminderEnabledSetting ? reminderEnabledSetting.setting_value === "true" : true;

    if (!isReminderAlertEnabled) {
      log("info", "skipped: switched off in system settings");
      return NextResponse.json({ 
        success: true, 
        message: "Checkout reminder is disabled in system settings."
      });
    }

    // ปรับวันนี้เป็นเที่ยงวันเพื่อหาจุดเริ่มต้นวัน (กัน Timezone Issue)
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    
    // คำนวณเวลาเริ่มและสิ้นสุดวัน
    const start = new Date(today);
    start.setHours(0, 0, 0, 0);
    const end = new Date(today);
    end.setHours(23, 59, 59, 999);

    // ดึงข้อมูลพนักงานที่เข้างานวันนี้ แต่ยังไม่ได้ออกงาน
    const records = await db.attendanceRecord.findMany({
      where: {
        date: {
          gte: start,
          lte: end,
        },
        check_out_time: null,
      },
      include: {
        user: true,
      },
    });

    // ไม่เตือนผู้ที่ได้รับอนุมัติลา/ไปราชการครึ่งบ่ายหรือเต็มวัน
    const exceptions = await Promise.all(
      records.map((r) => findApprovedExceptionForDay(db, r.user_id, today)),
    );
    const cids = records
      .filter((_, index) => !skipsCheckoutReminder(exceptions[index]?.period))
      .map(r => r.user.username)
      .filter((cid): cid is string => Boolean(cid && cid.length === 13));

    if (dryRun) {
      log("info", `dry run: would send to ${cids.length} (${records.length} checked in without checking out)`);
      return NextResponse.json({ success: true, dry_run: true, notified_count: cids.length, open_records: records.length });
    }

    let alertSent = true;
    if (cids.length > 0) {
      log("info", `sending to ${cids.length} (${records.length} checked in without checking out)`);
      
      const payload = {
        cid: cids,
        messages: [getCheckOutReminderFlexMessage()],
        message_title: "แจ้งเตือน: อย่าลืมลงเวลาออกงาน",
        message_html: "<div><strong>ประกาศแจ้งเตือน: อย่าลืมลงเวลาออกงาน (Check-out)</strong></div>",
        message_text: "คุณยังไม่ได้ลงเวลาออกงาน (Check-out) สำหรับวันนี้ กรุณาเข้าไปทำรายการในระบบเพื่อบันทึกประวัติให้สมบูรณ์",
        message_type: "HPT"
      };

      alertSent = await sendMophAlert(payload);
      if (!alertSent) log("error", "MOPH Alert did not accept the message (see [moph-alert] line above)");
    } else {
      log("info", "nobody to remind");
    }

    return NextResponse.json({
      success: alertSent,
      alert_sent: alertSent,
      notified_count: cids.length,
      message: "Checkout reminders executed",
    });
  } catch (error) {
    log("error", "failed", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

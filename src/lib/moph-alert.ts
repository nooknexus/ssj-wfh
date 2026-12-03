// src/lib/moph-alert.ts
import { serverLog } from "./server-log";

const MOPH_ALERT_BASE_URL = "https://morpromt2c.moph.go.th/alert/v3.1/messages";
const CLIENT_KEY = process.env.MOPH_ALERT_CLIENT_KEY;
const SECRET_KEY = process.env.MOPH_ALERT_SECRET_KEY;
/** ถ้า MOPH Alert ไม่ตอบภายในเวลานี้ ให้ถือว่าส่งไม่สำเร็จ แทนการค้าง */
const MOPH_ALERT_TIMEOUT_MS = 30_000;

/** ลิงก์เข้าระบบที่ปุ่มในข้อความแจ้งเตือนพาไป */
export const WFH_APP_URL = "https://wfh.plkhealth.go.th/";

export type MophAlertPayload = {
  cid: string[];
  messages: any[];
  message_title: string;
  message_html: string;
  message_text: string;
  message_type: string;
};

/**
 * ส่งข้อความไปยัง MOPH Alert API (v3.1)
 */
export async function sendMophAlert(payload: MophAlertPayload) {
  const label = `"${payload.message_title}" to ${payload.cid.length} user(s)`;
  if (!CLIENT_KEY || !SECRET_KEY) {
    serverLog("moph-alert", "warn", `not sent ${label}: MOPH_ALERT_CLIENT_KEY / MOPH_ALERT_SECRET_KEY not set`);
    return false;
  }

  try {
    const response = await fetch(MOPH_ALERT_BASE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "client-key": CLIENT_KEY,
        "secret-key": SECRET_KEY,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(MOPH_ALERT_TIMEOUT_MS),
    });

    if (!response.ok) {
      const errorText = await response.text();
      serverLog("moph-alert", "error", `failed ${label}: HTTP ${response.status} ${errorText.slice(0, 1000)}`);
      return false;
    }

    const data = await response.json().catch(() => ({}));
    serverLog("moph-alert", "info", `sent ${label}`, data);

    return true;
  } catch (error) {
    serverLog("moph-alert", "error", `request failed ${label}`, error);
    return false;
  }
}

/**
 * สร้าง Flex Message สำหรับยืนยันลงเวลาเข้างาน
 */
export function getCheckInFlexMessage(timeString: string) {
  return {
    type: "flex",
    altText: "ยืนยันลงเวลาเข้างาน",
    contents: {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        paddingAll: "0px",
        contents: [
          {
            type: "image",
            url: "https://plkhealth.moph.go.th/www/wp-content/uploads/2025/08/moph-flex-header-1-1.png",
            size: "full",
            aspectRatio: "3120:885",
            aspectMode: "cover"
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "text",
            text: "คุณได้ลงเวลาเข้างานเรียบร้อยแล้ว",
            wrap: true,
            size: "sm",
            color: "#64748b"
          },
          {
            type: "separator",
            margin: "md"
          },
          {
            type: "box",
            layout: "horizontal",
            contents: [
              {
                type: "text",
                text: "เวลาบันทึก:",
                size: "sm",
                color: "#64748b",
                flex: 1
              },
              {
                type: "text",
                text: timeString,
                size: "sm",
                color: "#0f172a",
                weight: "bold",
                flex: 2,
                align: "end"
              }
            ],
            margin: "md"
          }
        ],
        paddingAll: "16px"
      },
      footer: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "text",
            text: "ขอให้การปฏิบัติงานวันนี้ราบรื่น!",
            size: "xs",
            color: "#94a3b8",
            align: "center"
          }
        ],
        paddingAll: "12px"
      }
    }
  };
}

/** ปุ่ม "เข้าสู่ระบบลงเวลา" ท้ายข้อความแจ้งเตือน */
function openAppFooter() {
  return {
    type: "box",
    layout: "vertical",
    paddingAll: "12px",
    contents: [
      {
        type: "button",
        style: "primary",
        color: "#059669",
        height: "sm",
        action: { type: "uri", label: "เข้าสู่ระบบลงเวลา", uri: WFH_APP_URL },
      },
    ],
  };
}

/**
 * สร้าง Flex Message สำหรับเตือนผู้ที่ยังไม่ได้ลงเวลาเข้างาน
 */
export function getCheckInReminderFlexMessage() {
  return {
    type: "flex",
    altText: "แจ้งเตือน: คุณยังไม่ได้ลงเวลาเข้างาน",
    contents: {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        paddingAll: "0px",
        contents: [
          {
            type: "image",
            url: "https://plkhealth.moph.go.th/www/wp-content/uploads/2025/08/moph-flex-header-1-1.png",
            size: "full",
            aspectRatio: "3120:885",
            aspectMode: "cover"
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "text",
            text: "คุณยังไม่ได้ลงเวลาเข้างาน (Check-in) สำหรับวันนี้",
            wrap: true,
            size: "sm",
            color: "#0f172a",
            weight: "bold"
          },
          {
            type: "text",
            text: "กรุณาเข้าไปลงเวลาในระบบ หากวันนี้ลาหรือไปราชการ กรุณาแจ้งที่เมนู แผนงานล่วงหน้ารายสัปดาห์",
            wrap: true,
            size: "sm",
            color: "#64748b",
            margin: "sm"
          }
        ],
        paddingAll: "16px"
      },
      footer: openAppFooter(),
    }
  };
}

/**
 * สร้าง Flex Message สำหรับแจ้งเตือนการลงเวลาออกงาน
 */
export function getCheckOutReminderFlexMessage() {
  return {
    type: "flex",
    altText: "แจ้งเตือน: อย่าลืมลงเวลาออกงาน",
    contents: {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        paddingAll: "0px",
        contents: [
          {
            type: "image",
            url: "https://plkhealth.moph.go.th/www/wp-content/uploads/2025/08/moph-flex-header-1-1.png",
            size: "full",
            aspectRatio: "3120:885",
            aspectMode: "cover"
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "text",
            text: "คุณยังไม่ได้ลงเวลาออกงาน (Check-out) สำหรับวันนี้",
            wrap: true,
            size: "sm",
            color: "#0f172a",
            weight: "bold"
          },
          {
            type: "text",
            text: "กรุณาเข้าไปทำรายการในระบบเพื่อบันทึกข้อมูลการปฏิบัติงานของคุณให้สมบูรณ์",
            wrap: true,
            size: "sm",
            color: "#64748b",
            margin: "sm"
          }
        ],
        paddingAll: "16px"
      },
      footer: openAppFooter(),
    }
  };
}

/**
 * สร้าง Flex Message สำหรับยืนยันลงเวลาออกงาน
 */
export function getCheckOutFlexMessage(timeString: string) {
  return {
    type: "flex",
    altText: "ยืนยันลงเวลาออกงาน",
    contents: {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        paddingAll: "0px",
        contents: [
          {
            type: "image",
            url: "https://plkhealth.moph.go.th/www/wp-content/uploads/2025/08/moph-flex-header-1-1.png",
            size: "full",
            aspectRatio: "3120:885",
            aspectMode: "cover"
          }
        ]
      },
      body: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "text",
            text: "คุณได้ลงเวลาออกงานเรียบร้อยแล้ว",
            wrap: true,
            size: "sm",
            color: "#64748b"
          },
          {
            type: "separator",
            margin: "md"
          },
          {
            type: "box",
            layout: "horizontal",
            contents: [
              {
                type: "text",
                text: "เวลาบันทึก:",
                size: "sm",
                color: "#64748b",
                flex: 1
              },
              {
                type: "text",
                text: timeString,
                size: "sm",
                color: "#0f172a",
                weight: "bold",
                flex: 2,
                align: "end"
              }
            ],
            margin: "md"
          }
        ],
        paddingAll: "16px"
      },
      footer: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "text",
            text: "ขอบคุณสำหรับการปฏิบัติงานในวันนี้",
            size: "xs",
            color: "#94a3b8",
            align: "center"
          }
        ],
        paddingAll: "12px"
      }
    }
  };
}

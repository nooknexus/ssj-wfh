import { Prisma, type PrismaClient } from "@prisma/client";

/** state ของ LINE แยก purpose: state ของการล็อกอินใช้เชื่อมบัญชีไม่ได้ และกลับกัน */
export const LINE_STATE_PURPOSE = {
  login: "line-login",
  link: "line-link",
} as const;

/** อายุ state ของ LINE (ลิงก์เชื่อมบัญชีที่หลุดไปจะใช้ได้ไม่เกินเวลานี้) */
export const LINE_STATE_MAX_AGE_MS = 10 * 60 * 1000;

export const ALLOW_LINE_LOGIN_SETTING = "allow_line_login";

export async function isLineLoginEnabled(db: Pick<PrismaClient, "systemSetting">): Promise<boolean> {
  const setting = await db.systemSetting.findUnique({ where: { setting_key: ALLOW_LINE_LOGIN_SETTING } });
  return setting?.setting_value === "true";
}

export type LinkLineResult =
  | { status: "linked" | "replaced" }
  | { status: "already_linked" | "user_not_found" };

/**
 * ผูก LINE กับผู้ใช้ (ผู้ใช้เป็นคนเริ่มเอง)
 * - LINE หนึ่งบัญชีผูกได้ผู้ใช้เดียว ถ้าผูกกับคนอื่นอยู่ ไม่ย้ายให้อัตโนมัติ
 * - ผู้ใช้ที่ผูก LINE อื่นไว้แล้ว จะถูกแทนที่ด้วย LINE ใหม่
 */
export async function linkLineAccount(
  db: Pick<PrismaClient, "user">,
  { userId, lineUserId }: { userId: number; lineUserId: string },
): Promise<LinkLineResult> {
  const [user, owner] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { id: true, line_user_id: true } }),
    db.user.findUnique({ where: { line_user_id: lineUserId }, select: { id: true } }),
  ]);

  if (!user) return { status: "user_not_found" };
  if (owner && owner.id !== userId) return { status: "already_linked" };

  try {
    await db.user.update({
      where: { id: userId },
      data: { line_user_id: lineUserId, line_linked_at: new Date() },
    });
  } catch (error) {
    // มีคนผูก LINE นี้ไปพร้อมกันพอดี
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { status: "already_linked" };
    }
    throw error;
  }

  return { status: user.line_user_id && user.line_user_id !== lineUserId ? "replaced" : "linked" };
}

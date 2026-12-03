import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getLineConfig, getLineLoginUrl, getLineRedirectUri } from "@/lib/line-login";
import { createSignedState, deriveNonce } from "@/lib/signed-state";
import { getPublicBaseUrl } from "@/lib/url";
import { db } from "@/server/db";
import { LINE_STATE_PURPOSE, isLineLoginEnabled } from "@/server/services/line-account";

/**
 * เริ่มเข้าสู่ระบบ (?mode=login) หรือเชื่อมบัญชี (?mode=link) ด้วย LINE
 * ไม่ใช้ cookie: state ลงลายมือชื่อไว้ในตัว ตรวจได้แม้แอป LINE พากลับมาคนละเบราว์เซอร์
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode") === "link" ? "link" : "login";
  const baseUrl = getPublicBaseUrl(request);

  const fail = (code: string) => {
    const url =
      mode === "link"
        ? new URL(`/login/line-linked?status=${encodeURIComponent(code)}`, baseUrl)
        : new URL(`/login?error=${encodeURIComponent(code)}`, baseUrl);
    return Response.redirect(url, 302);
  };

  const config = getLineConfig();
  const secret = process.env.NEXTAUTH_SECRET;
  if (!config || !secret) return fail("line_not_configured");
  if (!(await isLineLoginEnabled(db))) return fail("line_disabled");

  let data: string | undefined;
  if (mode === "link") {
    // ผูกให้ผู้ที่ล็อกอินอยู่เท่านั้น รหัสผู้ใช้ไปกับ state ที่ลงลายมือชื่อ (แก้ไขไม่ได้ หมดอายุใน 10 นาที)
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return Response.redirect(new URL("/login?callbackUrl=%2F", baseUrl), 302);
    }
    data = session.user.id;
  }

  const purpose = LINE_STATE_PURPOSE[mode];
  const state = createSignedState({ secret, purpose, data });

  return Response.redirect(
    getLineLoginUrl({
      channelId: config.channelId,
      redirectUri: getLineRedirectUri(baseUrl),
      state,
      nonce: deriveNonce(state, secret, purpose),
    }),
    302,
  );
}

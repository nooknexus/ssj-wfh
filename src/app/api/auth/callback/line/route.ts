import { authLog } from "@/lib/auth-log";
import { authenticateWithLine, getLineRedirectUri } from "@/lib/line-login";
import { deriveNonce, readSignedState } from "@/lib/signed-state";
import { getPublicBaseUrl } from "@/lib/url";
import { db } from "@/server/db";
import { LINE_STATE_MAX_AGE_MS, LINE_STATE_PURPOSE, linkLineAccount } from "@/server/services/line-account";

const readState = (state: string | null, secret: string | undefined, purpose: string, maxAgeMs = LINE_STATE_MAX_AGE_MS) =>
  readSignedState({ state, secret, purpose, maxAgeMs });

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const remoteError = searchParams.get("error");
  const state = searchParams.get("state");
  const secret = process.env.NEXTAUTH_SECRET;
  const baseUrl = getPublicBaseUrl(request);
  const redirectUri = getLineRedirectUri(baseUrl);

  const toLogin = (params: Record<string, string>) => {
    const url = new URL("/login", baseUrl);
    url.searchParams.set("callbackUrl", "/");
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return Response.redirect(url, 302);
  };
  const toLinkResult = (params: Record<string, string>) => {
    const url = new URL("/login/line-linked", baseUrl);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return Response.redirect(url, 302);
  };

  const linkState = readState(state, secret, LINE_STATE_PURPOSE.link);
  const loginState = linkState ? null : readState(state, secret, LINE_STATE_PURPOSE.login);

  if (remoteError) {
    authLog("warn", `LINE returned error: ${remoteError}`, searchParams.get("error_description") ?? undefined);
    const cancelled = remoteError.toLowerCase() === "access_denied";
    if (linkState) return toLinkResult({ status: cancelled ? "cancelled" : "failed" });
    return toLogin({ error: cancelled ? "access_denied" : "line_failed" });
  }

  if (!linkState && !loginState) {
    // แยกกรณีลิงก์เชื่อมบัญชีหมดอายุ ออกจาก state ที่ไม่ถูกต้อง
    const expiredLink = readState(state, secret, LINE_STATE_PURPOSE.link, Number.POSITIVE_INFINITY);
    authLog("warn", `LINE callback rejected: state is ${expiredLink ? "expired (link)" : "missing, expired or invalid"}`);
    if (expiredLink) return toLinkResult({ status: "expired" });
    return toLogin({ error: "line_state_mismatch" });
  }

  if (!code) {
    return linkState ? toLinkResult({ status: "failed" }) : toLogin({ error: "missing_code" });
  }

  if (loginState) {
    // ส่งต่อให้หน้า login เรียก signIn("line-sso") ซึ่งตรวจ state ซ้ำและแลก code ฝั่ง server
    return toLogin({ code, provider: "line", lineState: state!, lineRedirectUri: redirectUri });
  }

  // เชื่อมบัญชี: ผูกให้ผู้ใช้ใน state ได้เลย ไม่ต้องมี session ในเบราว์เซอร์นี้
  const userId = Number(linkState!.data);
  if (!Number.isInteger(userId) || userId <= 0) return toLinkResult({ status: "failed" });

  let profile;
  try {
    profile = await authenticateWithLine({
      code,
      redirectUri,
      nonce: deriveNonce(state!, secret!, LINE_STATE_PURPOSE.link),
    });
  } catch (error) {
    authLog("error", `LINE link failed for user ${userId}:`, error);
    return toLinkResult({ status: "failed" });
  }

  const result = await linkLineAccount(db, { userId, lineUserId: profile.userId });
  authLog(result.status === "linked" || result.status === "replaced" ? "info" : "warn", `LINE link for user ${userId}: ${result.status}`);

  return toLinkResult({ status: result.status, ...(profile.name ? { name: profile.name } : {}) });
}

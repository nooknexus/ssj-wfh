import { createHmac, timingSafeEqual } from "crypto";

/**
 * LINE Login (OAuth 2.0 + OpenID Connect) สำหรับ web app
 * https://developers.line.biz/en/docs/line-login/integrate-line-login/
 *
 * LINE ไม่ส่งเลขบัตรหรือเลข ProviderID มา ระบบจึงใช้ `sub` (userId ของ LINE) ผูกกับผู้ใช้ที่มีอยู่แล้วเท่านั้น
 */

export const LINE_AUTHORIZE_URL = "https://access.line.me/oauth2/v2.1/authorize";
export const LINE_TOKEN_URL = "https://api.line.me/oauth2/v2.1/token";
export const LINE_ISSUER = "https://access.line.me";
export const LINE_SCOPE = "openid profile";

/** ถ้า LINE ไม่ตอบภายในเวลานี้ ให้ล้มเหลวทันที แทนการค้างจนผู้ใช้ต้องรอ */
const LINE_REQUEST_TIMEOUT_MS = 15_000;
/** เผื่อนาฬิกาเครื่อง server กับ LINE ไม่ตรงกัน */
const CLOCK_SKEW_SECONDS = 60;

export type LineConfig = { channelId: string; channelSecret: string };

export type LineProfile = {
  /** userId ของ LINE (แยกตาม provider ใน LINE Developers Console) */
  userId: string;
  name?: string;
  picture?: string;
};

export function getLineConfig(): LineConfig | null {
  const channelId = process.env.LINE_LOGIN_CHANNEL_ID?.trim();
  const channelSecret = process.env.LINE_LOGIN_CHANNEL_SECRET?.trim();
  if (!channelId || !channelSecret) return null;
  // Channel ID เป็นตัวเลขล้วน (เช่น 2001234567) ค่าที่ขึ้นต้นด้วย U คือ "Your user ID" ไม่ใช่ Channel ID
  if (!/^\d+$/.test(channelId)) {
    console.error(
      `[auth] LINE_LOGIN_CHANNEL_ID must be the numeric Channel ID from Basic settings, got "${channelId.slice(0, 4)}..."`,
    );
    return null;
  }
  return { channelId, channelSecret };
}

function requireLineConfig(): LineConfig {
  const config = getLineConfig();
  if (!config) throw new Error("LINE Login is not configured: LINE_LOGIN_CHANNEL_ID, LINE_LOGIN_CHANNEL_SECRET");
  return config;
}

export function getLineRedirectUri(baseUrl: string): string {
  return process.env.LINE_LOGIN_REDIRECT_URI?.trim() || `${baseUrl}/api/auth/callback/line`;
}

export function getLineLoginUrl({
  channelId,
  redirectUri,
  state,
  nonce,
}: {
  channelId: string;
  redirectUri: string;
  state: string;
  nonce: string;
}): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: channelId,
    redirect_uri: redirectUri,
    state,
    scope: LINE_SCOPE,
    nonce,
  });
  // LINE ต้องการช่องว่างใน scope เป็น %20 (URLSearchParams ใช้ +)
  return `${LINE_AUTHORIZE_URL}?${params.toString().replace(/\+/g, "%20")}`;
}

const decodeSegment = (segment: string) => JSON.parse(Buffer.from(segment, "base64url").toString("utf-8")) as Record<string, unknown>;

/**
 * ตรวจ ID token ของ web login (HS256 ลงลายมือชื่อด้วย channel secret)
 * https://developers.line.biz/en/docs/line-login/verify-id-token/
 */
export function verifyLineIdToken(
  idToken: string,
  { channelId, channelSecret, nonce, now = Date.now() }: LineConfig & { nonce: string; now?: number },
): LineProfile {
  const segments = idToken.split(".");
  if (segments.length !== 3) throw new Error("LINE ID token is malformed");
  const [headerPart, payloadPart, signaturePart] = segments;

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = decodeSegment(headerPart);
    payload = decodeSegment(payloadPart);
  } catch {
    throw new Error("LINE ID token is malformed");
  }

  if (header.alg !== "HS256") throw new Error(`LINE ID token uses unsupported alg: ${String(header.alg)}`);

  const expected = Buffer.from(createHmac("sha256", channelSecret).update(`${headerPart}.${payloadPart}`).digest("base64url"));
  const actual = Buffer.from(signaturePart);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new Error("LINE ID token signature is invalid");
  }

  const nowSeconds = Math.floor(now / 1000);
  if (payload.iss !== LINE_ISSUER) throw new Error("LINE ID token issuer is invalid");
  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audience.includes(channelId)) throw new Error("LINE ID token audience is invalid");
  if (typeof payload.exp !== "number" || payload.exp + CLOCK_SKEW_SECONDS < nowSeconds) {
    throw new Error("LINE ID token is expired");
  }
  if (payload.nonce !== nonce) throw new Error("LINE ID token nonce is invalid");
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error("LINE ID token has no subject");

  return {
    userId: payload.sub,
    name: typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : undefined,
    picture: typeof payload.picture === "string" && payload.picture ? payload.picture : undefined,
  };
}

async function readResponseBody(response: Response) {
  const rawBody = await response.text();
  try {
    return JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return rawBody;
  }
}

/** แลก code เป็น token แล้วตรวจ ID token คืนตัวตน LINE ของผู้ใช้ */
export async function authenticateWithLine({
  code,
  redirectUri,
  nonce,
}: {
  code: string;
  redirectUri: string;
  nonce: string;
}): Promise<LineProfile> {
  const config = requireLineConfig();

  const response = await fetch(LINE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: config.channelId,
      client_secret: config.channelSecret,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(LINE_REQUEST_TIMEOUT_MS),
  });
  const payload = await readResponseBody(response);

  if (!response.ok || !payload || typeof payload !== "object") {
    throw new Error(`LINE token exchange failed (HTTP ${response.status}): ${JSON.stringify(payload)}`);
  }

  const idToken = payload.id_token;
  if (typeof idToken !== "string") throw new Error("LINE token response has no id_token (openid scope missing?)");

  return verifyLineIdToken(idToken, { ...config, nonce });
}

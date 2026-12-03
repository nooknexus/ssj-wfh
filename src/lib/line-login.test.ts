import { createHmac } from "crypto";
import { describe, expect, it, vi } from "vitest";
import { LINE_ISSUER, getLineLoginUrl, verifyLineIdToken } from "./line-login";

const config = { channelId: "1234567890", channelSecret: "channel-secret" };
const nowMs = Date.UTC(2026, 11, 3, 1, 0);
const nowSeconds = Math.floor(nowMs / 1000);

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

const makeToken = (
  claims: Record<string, unknown> = {},
  { secret = config.channelSecret, alg = "HS256" }: { secret?: string; alg?: string } = {},
) => {
  const header = encode({ alg, typ: "JWT" });
  const payload = encode({
    iss: LINE_ISSUER,
    sub: "U1234567890abcdef",
    aud: config.channelId,
    exp: nowSeconds + 3600,
    iat: nowSeconds,
    nonce: "nonce-1",
    name: "สมชาย",
    picture: "https://profile.line-scdn.net/abc",
    ...claims,
  });
  const signature = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
};

const verify = (token: string, nonce = "nonce-1") => verifyLineIdToken(token, { ...config, nonce, now: nowMs });

describe("verifyLineIdToken", () => {
  it("returns the LINE user from a valid token", () => {
    expect(verify(makeToken())).toEqual({
      userId: "U1234567890abcdef",
      name: "สมชาย",
      picture: "https://profile.line-scdn.net/abc",
    });
  });

  it("works without profile claims", () => {
    expect(verify(makeToken({ name: undefined, picture: undefined }))).toEqual({ userId: "U1234567890abcdef" });
  });

  it("rejects a token signed with another secret", () => {
    expect(() => verify(makeToken({}, { secret: "other" }))).toThrow(/signature/);
  });

  it("rejects a token that is not HS256", () => {
    expect(() => verify(makeToken({}, { alg: "none" }))).toThrow(/alg/);
  });

  it("rejects the wrong issuer, audience, nonce or an expired token", () => {
    expect(() => verify(makeToken({ iss: "https://evil.example" }))).toThrow(/issuer/);
    expect(() => verify(makeToken({ aud: "999" }))).toThrow(/audience/);
    expect(() => verify(makeToken(), "other-nonce")).toThrow(/nonce/);
    expect(() => verify(makeToken({ exp: nowSeconds - 120 }))).toThrow(/expired/);
  });

  it("rejects malformed tokens", () => {
    expect(() => verify("abc")).toThrow(/malformed/);
    expect(() => verify("a.b.c")).toThrow(/malformed/);
  });
});

describe("getLineLoginUrl", () => {
  it("builds the authorize URL with a %20-separated scope", () => {
    const url = getLineLoginUrl({ channelId: "1234567890", redirectUri: "https://wfh.example/api/auth/callback/line", state: "s.t", nonce: "n" });
    expect(url.startsWith("https://access.line.me/oauth2/v2.1/authorize?")).toBe(true);
    expect(url).toContain("scope=openid%20profile");
    const params = new URL(url).searchParams;
    expect(params.get("response_type")).toBe("code");
    expect(params.get("client_id")).toBe("1234567890");
    expect(params.get("redirect_uri")).toBe("https://wfh.example/api/auth/callback/line");
    expect(params.get("state")).toBe("s.t");
    expect(params.get("nonce")).toBe("n");
    expect(params.has("bot_prompt")).toBe(false);
  });
});

describe("getLineConfig", () => {
  it("refuses a LINE user ID put in place of the Channel ID", async () => {
    const { getLineConfig } = await import("./line-login");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("LINE_LOGIN_CHANNEL_SECRET", "secret");
    vi.stubEnv("LINE_LOGIN_CHANNEL_ID", "U6397d01b2786d6ad985bc560b74f5b17");
    expect(getLineConfig()).toBeNull();
    expect(spy).toHaveBeenCalled();
    vi.stubEnv("LINE_LOGIN_CHANNEL_ID", "2001234567");
    expect(getLineConfig()).toEqual({ channelId: "2001234567", channelSecret: "secret" });
    vi.unstubAllEnvs();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSignedState } from "./signed-state";

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  systemSetting: { findUnique: vi.fn(), findFirst: vi.fn() },
}));
const line = vi.hoisted(() => ({ authenticateWithLine: vi.fn() }));

vi.mock("@/server/db", () => ({ db }));
vi.mock("@/lib/morprom-notify", () => ({ sendMorPromNotify: vi.fn(), buildNewUserFlex: vi.fn() }));
vi.mock("@/lib/thaid", () => ({ authenticateWithThaiD: vi.fn() }));
vi.mock("@/lib/sso", () => ({ authenticateWithMOPH: vi.fn() }));
vi.mock("@/lib/line-login", () => line);

import { authOptions } from "./auth";

type Authorize = (credentials: Record<string, string>) => Promise<unknown>;
const lineProvider = (authOptions.providers as unknown as { options: { id: string; authorize: Authorize } }[]).find(
  (provider) => provider.options.id === "line-sso",
)!;
const authorize = lineProvider.options.authorize;

const SECRET = "test-secret";
const loginState = () => createSignedState({ secret: SECRET, purpose: "line-login" });
const credentials = (state = loginState()) => ({ code: "c", state, redirectUri: "https://wfh.example/api/auth/callback/line" });

describe("LINE sign-in", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXTAUTH_SECRET", SECRET);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.systemSetting.findUnique.mockResolvedValue({ setting_value: "true" });
    line.authenticateWithLine.mockResolvedValue({ userId: "U1", name: "สมชาย" });
  });

  it("signs in the user who linked this LINE account", async () => {
    db.user.findUnique.mockResolvedValue({ id: 5, name_th: "สมชาย ใจดี", name_eng: null, email: null, status: "active" });

    await expect(authorize(credentials())).resolves.toMatchObject({ id: "5", name: "สมชาย ใจดี" });
    expect(db.user.findUnique).toHaveBeenCalledWith({ where: { line_user_id: "U1" } });
    expect(line.authenticateWithLine.mock.calls[0][0].nonce).toEqual(expect.any(String));
  });

  it("refuses a LINE account that is not linked", async () => {
    db.user.findUnique.mockResolvedValue(null);
    await expect(authorize(credentials())).rejects.toThrow("line_not_linked");
  });

  it("refuses when LINE login is switched off", async () => {
    db.systemSetting.findUnique.mockResolvedValue({ setting_value: "false" });
    await expect(authorize(credentials())).rejects.toThrow("line_disabled");
    expect(line.authenticateWithLine).not.toHaveBeenCalled();
  });

  it("refuses a state made for linking, or a forged one", async () => {
    const linkState = createSignedState({ secret: SECRET, purpose: "line-link", data: "5" });
    await expect(authorize(credentials(linkState))).rejects.toThrow("line_state_mismatch");
    await expect(authorize(credentials("forged.state.value"))).rejects.toThrow("line_state_mismatch");
    expect(line.authenticateWithLine).not.toHaveBeenCalled();
  });

  it("reports a failed exchange with a stable error code", async () => {
    line.authenticateWithLine.mockRejectedValue(new Error("LINE token exchange failed (HTTP 400)"));
    await expect(authorize(credentials())).rejects.toThrow("sso_exchange_failed");
  });
});

describe("session callback", () => {
  it("returns an empty session instead of null when the token has no user", async () => {
    const session = await authOptions.callbacks!.session!({
      session: { user: {}, expires: "2026-12-04T00:00:00.000Z" },
      token: {},
    } as never);
    // next-auth's client calls Object.keys() on the response: null would throw CLIENT_FETCH_ERROR
    expect(session).toEqual({});
  });
});

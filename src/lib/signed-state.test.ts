import { describe, expect, it } from "vitest";
import { createSignedState, deriveNonce, readSignedState } from "./signed-state";

const secret = "test-secret";
const now = Date.UTC(2026, 11, 3, 1, 0);
const read = (state: string, overrides: Partial<Parameters<typeof readSignedState>[0]> = {}) =>
  readSignedState({ state, secret, purpose: "line-link", maxAgeMs: 10 * 60 * 1000, now, ...overrides });

describe("signed state", () => {
  it("carries data and gives it back unchanged", () => {
    const state = createSignedState({ secret, purpose: "line-link", data: "42", now });
    expect(read(state)).toEqual({ data: "42" });
  });

  it("returns null data when none was stored", () => {
    const state = createSignedState({ secret, purpose: "line-link", now });
    expect(read(state)).toEqual({ data: null });
  });

  it("refuses a state made for another purpose", () => {
    const state = createSignedState({ secret, purpose: "line-login", data: "42", now });
    expect(read(state)).toBeNull();
  });

  it("refuses a state whose data was swapped", () => {
    const state = createSignedState({ secret, purpose: "line-link", data: "42", now });
    const parts = state.split(".");
    parts[2] = Buffer.from("7").toString("base64url");
    expect(read(parts.join("."))).toBeNull();
  });

  it("refuses an expired state", () => {
    const state = createSignedState({ secret, purpose: "line-link", data: "42", now });
    expect(read(state, { now: now + 10 * 60 * 1000 + 1 })).toBeNull();
  });

  it("derives a different nonce per state and purpose", () => {
    const a = createSignedState({ secret, purpose: "line-login", now });
    const b = createSignedState({ secret, purpose: "line-login", now });
    expect(deriveNonce(a, secret, "line-login")).toBe(deriveNonce(a, secret, "line-login"));
    expect(deriveNonce(a, secret, "line-login")).not.toBe(deriveNonce(b, secret, "line-login"));
    expect(deriveNonce(a, secret, "line-login")).not.toBe(deriveNonce(a, secret, "line-link"));
  });
});

import { describe, expect, it } from "vitest";
import { THAID_STATE_MAX_AGE_MS, createThaidState, verifyThaidState } from "./thaid-state";

const secret = "test-secret";
const now = Date.UTC(2026, 11, 3, 1, 0);

describe("ThaiD state", () => {
  it("accepts a state it issued, without any cookie", () => {
    expect(verifyThaidState(createThaidState(secret, now), secret, now + 60_000)).toBe(true);
  });

  it("rejects a state signed with another secret", () => {
    expect(verifyThaidState(createThaidState("other-secret", now), secret, now)).toBe(false);
  });

  it("rejects a tampered state", () => {
    const [, nonce, signature] = createThaidState(secret, now).split(".");
    const forged = `${(now + 1000).toString(36)}.${nonce}.${signature}`;
    expect(verifyThaidState(forged, secret, now)).toBe(false);
  });

  it("rejects an expired state", () => {
    expect(verifyThaidState(createThaidState(secret, now), secret, now + THAID_STATE_MAX_AGE_MS + 1)).toBe(false);
  });

  it("rejects empty or malformed values", () => {
    expect(verifyThaidState(null, secret, now)).toBe(false);
    expect(verifyThaidState("abc", secret, now)).toBe(false);
    expect(verifyThaidState(createThaidState(secret, now), undefined, now)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { formatAuthLogTime } from "./auth-log";

describe("formatAuthLogTime", () => {
  it("shows Thai local time whatever the server time zone", () => {
    expect(formatAuthLogTime(new Date("2026-12-03T01:05:12Z"))).toBe("2026-12-03 08:05:12");
  });
});

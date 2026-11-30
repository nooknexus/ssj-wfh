import { describe, expect, it } from "vitest";
import {
  createStartTimeResolver,
  findScheduleOn,
  parseStartTimeSlots,
  planNewSchedule,
  toDayKey,
} from "./work-schedule";

/** คอลัมน์ DATE ที่อ่านจากฐานข้อมูลเป็นเที่ยงคืน UTC */
const dbDate = (value: string) => new Date(`${value}T00:00:00.000Z`);
const localDay = (year: number, month: number, day: number, hour = 12) => new Date(year, month - 1, day, hour);

describe("parseStartTimeSlots", () => {
  it("should default to 07:30–09:30 every 30 minutes", () => {
    expect(parseStartTimeSlots(undefined)).toEqual(["07:30", "08:00", "08:30", "09:00", "09:30"]);
    expect(parseStartTimeSlots("  ")).toEqual(["07:30", "08:00", "08:30", "09:00", "09:30"]);
  });

  it("should drop invalid or repeated slots and sort them", () => {
    expect(parseStartTimeSlots("09:00, 7:30, 08:00,09:00,25:00")).toEqual(["08:00", "09:00"]);
  });
});

describe("findScheduleOn / createStartTimeResolver", () => {
  const schedules = [
    { user_id: 1, start_time: "09:30", effective_from: dbDate("2026-11-01"), effective_to: dbDate("2026-11-15") },
    { user_id: 1, start_time: "07:30", effective_from: dbDate("2026-11-16"), effective_to: null },
    { user_id: 2, start_time: "09:00", effective_from: dbDate("2026-12-01"), effective_to: null },
  ];
  const resolve = createStartTimeResolver(schedules, "08:30");

  it("should use the slot in effect on that day, including both end days", () => {
    expect(resolve(1, localDay(2026, 11, 1, 6))).toBe("09:30");
    expect(resolve(1, localDay(2026, 11, 15, 23))).toBe("09:30");
    expect(resolve(1, localDay(2026, 11, 16, 0))).toBe("07:30");
    expect(resolve(1, localDay(2027, 3, 1))).toBe("07:30");
  });

  it("should fall back to the default start time outside any slot or for other people", () => {
    expect(resolve(1, localDay(2026, 10, 31))).toBe("08:30");
    expect(resolve(2, localDay(2026, 11, 30))).toBe("08:30");
    expect(resolve(3, localDay(2026, 12, 2))).toBe("08:30");
  });

  it("should prefer the slot that started last when spans overlap", () => {
    const overlapping = [
      { user_id: 1, start_time: "09:00", effective_from: dbDate("2026-11-01"), effective_to: null },
      { user_id: 1, start_time: "08:00", effective_from: dbDate("2026-11-10"), effective_to: null },
    ];
    expect(findScheduleOn(overlapping, 1, localDay(2026, 11, 20))?.start_time).toBe("08:00");
  });
});

describe("planNewSchedule", () => {
  const existing = [{ id: 7, effective_from: dbDate("2026-11-01"), effective_to: null }];

  it("should close an open slot the day before the new one starts", () => {
    const plan = planNewSchedule(existing, { effectiveFrom: localDay(2026, 12, 1), effectiveTo: null });
    expect("error" in plan).toBe(false);
    if ("error" in plan) return;
    expect(plan.close?.id).toBe(7);
    expect(toDayKey(plan.close!.effectiveTo)).toBe(20261130);
  });

  it("should allow the first slot, including one back-dated", () => {
    expect(planNewSchedule([], { effectiveFrom: localDay(2026, 10, 1), effectiveTo: null })).toEqual({ close: null });
  });

  it("should reject an end date before the start date", () => {
    expect(planNewSchedule([], { effectiveFrom: localDay(2026, 12, 2), effectiveTo: localDay(2026, 12, 1) })).toEqual({
      error: "วันสิ้นสุดต้องไม่ก่อนวันเริ่มมีผล",
    });
  });

  it("should reject a span that overlaps a closed slot or starts on or before an open one", () => {
    const closed = [{ id: 3, effective_from: dbDate("2026-11-01"), effective_to: dbDate("2026-11-30") }];
    expect("error" in planNewSchedule(closed, { effectiveFrom: localDay(2026, 11, 20), effectiveTo: null })).toBe(true);
    expect("error" in planNewSchedule(existing, { effectiveFrom: localDay(2026, 11, 1), effectiveTo: null })).toBe(true);
    expect(
      "error" in planNewSchedule(existing, { effectiveFrom: localDay(2026, 10, 1), effectiveTo: localDay(2026, 11, 5) }),
    ).toBe(true);
  });

  it("should allow a span that ends before a later slot starts", () => {
    expect(
      planNewSchedule(existing, { effectiveFrom: localDay(2026, 10, 1), effectiveTo: localDay(2026, 10, 31) }),
    ).toEqual({ close: null });
  });
});

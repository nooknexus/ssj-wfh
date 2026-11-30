import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../utils/holidays", () => ({
  getThaiHolidaysForRange: vi.fn().mockResolvedValue([]),
  isHoliday: vi.fn().mockReturnValue(false),
}));

vi.mock("@/lib/moph-alert", () => ({
  sendMophAlert: vi.fn(),
  getCheckInFlexMessage: vi.fn(),
  getCheckOutFlexMessage: vi.fn(),
}));

import { attendanceRouter } from "./attendance";

const createDb = (departmentId: number | null) => {
  const userFindMany = vi.fn().mockResolvedValue([{ id: 1 }, { id: 2 }]);
  return {
    userFindMany,
    db: {
      user: {
        findUnique: vi.fn().mockResolvedValue({ department_id: departmentId }),
        findMany: userFindMany,
      },
      attendanceRecord: { findMany: vi.fn().mockResolvedValue([]) },
      leaveRequest: { findMany: vi.fn().mockResolvedValue([{ user_id: 2 }, { user_id: null }]) },
      attendanceException: { findMany: vi.fn().mockResolvedValue([]) },
      workSchedule: { findMany: vi.fn().mockResolvedValue([]) },
      systemSetting: { findUnique: vi.fn().mockResolvedValue(null) },
    },
  };
};

const createCaller = (roles: string[], db: Record<string, unknown>) =>
  attendanceRouter.createCaller({
    session: { user: { id: "9", roles } } as never,
    db: db as never,
  });

describe("attendance.getTodayOverview", () => {
  it("rejects regular staff", async () => {
    const { db } = createDb(3);
    await expect(createCaller(["staff"], db).getTodayOverview()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("limits a leader to active users of their own department", async () => {
    const { db, userFindMany } = createDb(3);
    const result = await createCaller(["leader"], db).getTodayOverview();

    expect(userFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "active", department_id: 3 } }),
    );
    expect(result).toMatchObject({ total: 2, onLeave: 1, notCheckedIn: 1 });
  });

  it("shows HR every active user", async () => {
    const { db, userFindMany } = createDb(3);
    await createCaller(["hradmin"], db).getTodayOverview();

    expect(userFindMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "active" } }));
  });

  it("rejects a leader without a department", async () => {
    const { db } = createDb(null);
    await expect(createCaller(["leader"], db).getTodayOverview()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("attendance.getMyMonthOverview", () => {
  it("reads only the signed-in user's own records for any role", async () => {
    const recordFindMany = vi.fn().mockResolvedValue([]);
    const leaveFindMany = vi.fn().mockResolvedValue([]);
    const exceptionFindMany = vi.fn().mockResolvedValue([]);
    const db = {
      attendanceRecord: { findMany: recordFindMany },
      leaveRequest: { findMany: leaveFindMany },
      attendanceException: { findMany: exceptionFindMany },
      workSchedule: { findMany: vi.fn().mockResolvedValue([]) },
      systemSetting: { findUnique: vi.fn().mockResolvedValue(null) },
    };

    const result = await createCaller(["staff"], db).getMyMonthOverview();

    for (const findMany of [recordFindMany, leaveFindMany, exceptionFindMany]) {
      expect(findMany.mock.calls[0][0].where.user_id).toBe(9);
    }
    expect(result.onTime).toBe(0);
  });
});

describe("attendance.updateRemark", () => {
  it("saves a trimmed remark on the user's own record", async () => {
    const update = vi.fn().mockResolvedValue({ id: 4, remark: "รถติดมาก" });
    const db = { attendanceRecord: { findFirst: vi.fn().mockResolvedValue({ id: 4 }), update } };

    await createCaller(["staff"], db).updateRemark({ id: 4, remark: "  รถติดมาก  " });

    expect(db.attendanceRecord.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 4, user_id: 9 } }));
    expect(update).toHaveBeenCalledWith({ where: { id: 4 }, data: { remark: "รถติดมาก" } });
  });

  it("clears the remark when it is left empty", async () => {
    const update = vi.fn().mockResolvedValue({ id: 4, remark: null });
    const db = { attendanceRecord: { findFirst: vi.fn().mockResolvedValue({ id: 4 }), update } };

    await createCaller(["staff"], db).updateRemark({ id: 4, remark: "   " });

    expect(update).toHaveBeenCalledWith({ where: { id: 4 }, data: { remark: null } });
  });

  it("refuses to edit someone else's record", async () => {
    const update = vi.fn();
    const db = { attendanceRecord: { findFirst: vi.fn().mockResolvedValue(null), update } };

    await expect(createCaller(["hradmin"], db).updateRemark({ id: 99, remark: "x" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects remarks that are too long", async () => {
    const db = { attendanceRecord: { findFirst: vi.fn(), update: vi.fn() } };
    await expect(createCaller(["staff"], db).updateRemark({ id: 4, remark: "ก".repeat(501) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("attendance.checkOut work summary", () => {
  const dbWith = (requireTasks: string | null) => {
    const update = vi.fn().mockResolvedValue({ id: 4 });
    return {
      update,
      db: {
        attendanceRecord: { findFirst: vi.fn().mockResolvedValue({ id: 4, check_out_time: null }), update },
        systemSetting: {
          findUnique: vi.fn(({ where }: { where: { setting_key: string } }) =>
            Promise.resolve(where.setting_key === "require_checkout_tasks" && requireTasks !== null ? { setting_value: requireTasks } : null),
          ),
        },
        user: { findUnique: vi.fn().mockResolvedValue(null) },
      },
    };
  };

  it("refuses to check out without a summary while it is required", async () => {
    const { db, update } = dbWith(null);
    await expect(createCaller(["staff"], db).checkOut({ tasks: "   " })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(update).not.toHaveBeenCalled();
  });

  it("allows checking out without a summary when it is switched off", async () => {
    const { db, update } = dbWith("false");
    await createCaller(["staff"], db).checkOut({ tasks: "" });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tasks: null }) }));
  });

  it("still saves a summary when one is given", async () => {
    const { db, update } = dbWith("true");
    await createCaller(["staff"], db).checkOut({ tasks: "  ประชุมทีม  " });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tasks: "ประชุมทีม" }) }));
  });
});

describe("attendance.checkIn date before 07:00 (UTC is still the previous day)", () => {
  const originalTz = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = "Asia/Bangkok";
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-22T23:12:00Z")); // 06:12 น. วันที่ 23 พ.ย. เวลาไทย
  });
  afterEach(() => {
    vi.useRealTimers();
    process.env.TZ = originalTz;
  });

  const dbFor = () => {
    const create = vi.fn().mockResolvedValue({ id: 1 });
    const wfhFindFirst = vi.fn().mockResolvedValue({ id: 3 });
    return {
      create,
      wfhFindFirst,
      db: {
        attendanceRecord: { findFirst: vi.fn().mockResolvedValue(null), create },
        attendanceException: { findMany: vi.fn().mockResolvedValue([]) },
        workSchedule: { findMany: vi.fn().mockResolvedValue([]) },
        wfhRequest: { findFirst: wfhFindFirst },
        systemSetting: { findUnique: vi.fn().mockResolvedValue(null) },
        user: { findUnique: vi.fn().mockResolvedValue(null) },
      },
    };
  };

  it("stores the Thai calendar date in the DATE column", async () => {
    const { db, create } = dbFor();
    await createCaller(["staff"], db).checkIn({ workType: "office" });

    const data = create.mock.calls[0][0].data;
    // คอลัมน์ DATE เก็บวันตาม UTC จึงต้องเป็นวันที่ 23 เมื่อแปลงเป็น UTC
    expect(data.date.toISOString().slice(0, 10)).toBe("2026-11-23");
    expect(data.check_in_time.toISOString()).toBe("2026-11-22T23:12:00.000Z");
  });

  it("finds a WFH request approved for today", async () => {
    const { db, wfhFindFirst } = dbFor();
    await createCaller(["staff"], db).checkIn({ workType: "wfh" });

    const where = wfhFindFirst.mock.calls[0][0].where;
    // start_date (DATE วันที่ 23) ต้องอยู่ในเงื่อนไข: เทียบกับสิ้นวันไทย ไม่ใช่เวลาปัจจุบัน
    expect(where.start_date.lte.getTime()).toBeGreaterThanOrEqual(new Date("2026-11-23T00:00:00Z").getTime());
  });
});

describe("office radius enforcement", () => {
  // สำนักงานค่าเริ่มต้น 16.8173716, 100.2584649 รัศมี 100 ม.
  const NEAR = { lat: 16.8174, lng: 100.2585 };
  const FAR = { lat: 16.8273716, lng: 100.2584649 }; // ห่างราว 1.1 กม.

  const settingsDb = (requireRadius: string | null) => ({
    findUnique: vi.fn(({ where }: { where: { setting_key: string } }) =>
      Promise.resolve(where.setting_key === "require_office_radius" && requireRadius !== null ? { setting_value: requireRadius } : null),
    ),
  });
  const checkInDb = (requireRadius: string | null) => {
    const create = vi.fn().mockResolvedValue({ id: 1 });
    return {
      create,
      db: {
        attendanceRecord: { findFirst: vi.fn().mockResolvedValue(null), create },
        attendanceException: { findMany: vi.fn().mockResolvedValue([]) },
        workSchedule: { findMany: vi.fn().mockResolvedValue([]) },
        wfhRequest: { findFirst: vi.fn().mockResolvedValue({ id: 3 }) },
        systemSetting: settingsDb(requireRadius),
        user: { findUnique: vi.fn().mockResolvedValue(null) },
      },
    };
  };
  const checkOutDb = (requireRadius: string | null, workType = "office") => {
    const update = vi.fn().mockResolvedValue({ id: 4 });
    return {
      update,
      db: {
        attendanceRecord: { findFirst: vi.fn().mockResolvedValue({ id: 4, check_out_time: null, work_type: workType }), update },
        systemSetting: settingsDb(requireRadius),
        user: { findUnique: vi.fn().mockResolvedValue(null) },
      },
    };
  };

  it("lets office check-ins through from anywhere while the switch is off", async () => {
    const { db, create } = checkInDb(null);
    await createCaller(["staff"], db).checkIn({ workType: "office", ...FAR });
    expect(create).toHaveBeenCalled();
  });

  it("refuses an office check-in outside the radius when the switch is on", async () => {
    const { db, create } = checkInDb("true");
    await expect(createCaller(["staff"], db).checkIn({ workType: "office", ...FAR })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuses an office check-in without coordinates when the switch is on", async () => {
    const { db } = checkInDb("true");
    await expect(createCaller(["staff"], db).checkIn({ workType: "office" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("accepts an office check-in inside the radius and any WFH check-in", async () => {
    const inside = checkInDb("true");
    await createCaller(["staff"], inside.db).checkIn({ workType: "office", ...NEAR });
    expect(inside.create).toHaveBeenCalled();

    const wfh = checkInDb("true");
    await createCaller(["staff"], wfh.db).checkIn({ workType: "wfh", ...FAR });
    expect(wfh.create).toHaveBeenCalled();
  });

  it("refuses an office check-out outside the radius but not an onsite one", async () => {
    const office = checkOutDb("true");
    await expect(createCaller(["staff"], office.db).checkOut({ tasks: "งาน", ...FAR })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(office.update).not.toHaveBeenCalled();

    const onsite = checkOutDb("true", "onsite");
    await createCaller(["staff"], onsite.db).checkOut({ tasks: "งาน", ...FAR });
    expect(onsite.update).toHaveBeenCalled();
  });
});

describe("flexible start time (เข้างานเหลื่อมเวลา)", () => {
  const originalTz = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = "Asia/Bangkok";
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T02:12:00Z")); // 09:12 น. วันที่ 30 พ.ย. เวลาไทย
  });
  afterEach(() => {
    vi.useRealTimers();
    process.env.TZ = originalTz;
  });

  const schedule = (startTime: string) => ({
    user_id: 9,
    start_time: startTime,
    effective_from: new Date("2026-11-01T00:00:00Z"),
    effective_to: null,
  });

  const checkInDb = (schedules: unknown[]) => {
    const create = vi.fn().mockResolvedValue({ id: 1 });
    return {
      create,
      db: {
        attendanceRecord: { findFirst: vi.fn().mockResolvedValue(null), create },
        attendanceException: { findMany: vi.fn().mockResolvedValue([]) },
        workSchedule: { findMany: vi.fn().mockResolvedValue(schedules) },
        systemSetting: { findUnique: vi.fn().mockResolvedValue(null) },
        user: { findUnique: vi.fn().mockResolvedValue(null) },
      },
    };
  };

  it("does not count a check-in before the person's own start time as late", async () => {
    const { db, create } = checkInDb([schedule("09:30")]);
    await createCaller(["staff"], db).checkIn({ workType: "office" });
    expect(create.mock.calls[0][0].data.status).toBe("on_time");
  });

  it("still uses the central 08:30 for people without a slot", async () => {
    const { db, create } = checkInDb([]);
    await createCaller(["staff"], db).checkIn({ workType: "office" });
    expect(create.mock.calls[0][0].data.status).toBe("late");
  });

  it("recomputes the history status from a slot set after check-in", async () => {
    const record = {
      id: 5,
      user_id: 9,
      date: new Date("2026-11-27T00:00:00Z"),
      work_type: "office",
      check_in_time: new Date("2026-11-27T02:00:00Z"), // 09:00 น.
      status: "late",
      photos: [],
    };
    const db = {
      attendanceRecord: { findMany: vi.fn().mockResolvedValue([record]) },
      attendanceException: { findMany: vi.fn().mockResolvedValue([]) },
      workSchedule: { findMany: vi.fn().mockResolvedValue([schedule("09:00")]) },
      systemSetting: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    const [result] = await createCaller(["staff"], db).getHistory({ limit: 10 });
    expect(result.status).toBe("on_time");
  });
});

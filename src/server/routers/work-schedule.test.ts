import { describe, expect, it, vi } from "vitest";
import { workScheduleRouter } from "./work-schedule";

const settings = (values: Record<string, string>) => ({
  findUnique: vi.fn(({ where }: { where: { setting_key: string } }) =>
    Promise.resolve(where.setting_key in values ? { setting_value: values[where.setting_key] } : null),
  ),
});

const createDb = (options: { enabled?: boolean; existing?: unknown[]; departmentId?: number | null } = {}) => {
  const create = vi.fn().mockResolvedValue({ id: 99 });
  const update = vi.fn().mockResolvedValue({ id: 1 });
  const userFindMany = vi.fn().mockResolvedValue([]);
  const db = {
    systemSetting: settings({ allow_flexible_hours: options.enabled === false ? "false" : "true" }),
    user: {
      findUnique: vi.fn().mockResolvedValue({ id: 5, department_id: options.departmentId ?? 3 }),
      findMany: userFindMany,
    },
    workSchedule: {
      findMany: vi.fn().mockResolvedValue(options.existing ?? []),
      findUnique: vi.fn(),
      create,
      update,
      delete: vi.fn(),
    },
    $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(db)),
  };
  return { db, create, update, userFindMany };
};

const caller = (roles: string[], db: unknown) =>
  workScheduleRouter.createCaller({ session: { user: { id: "9", roles } } as never, db: db as never });

describe("workSchedule.create", () => {
  const input = { userId: 5, startTime: "09:30", effectiveFrom: "2026-12-01" };

  it("lets HR add a slot and closes the open one the day before", async () => {
    const { db, create, update } = createDb({
      existing: [{ id: 1, effective_from: new Date("2026-11-01T00:00:00Z"), effective_to: null }],
    });
    await caller(["hradmin"], db).create(input);

    const closedTo: Date = update.mock.calls[0][0].data.effective_to;
    expect(update.mock.calls[0][0].where).toEqual({ id: 1 });
    expect([closedTo.getFullYear(), closedTo.getMonth() + 1, closedTo.getDate()]).toEqual([2026, 11, 30]);
    expect(create.mock.calls[0][0].data).toMatchObject({ user_id: 5, start_time: "09:30", effective_to: null, created_by: 9 });
  });

  it("refuses leaders and staff", async () => {
    const { db } = createDb();
    await expect(caller(["leader"], db).create(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller(["staff"], db).create(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses a start time outside the configured slots", async () => {
    const { db, create } = createDb();
    await expect(caller(["hradmin"], db).create({ ...input, startTime: "10:00" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuses changes while flexible hours are switched off", async () => {
    const { db } = createDb({ enabled: false });
    await expect(caller(["hradmin"], db).create(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuses an overlapping span", async () => {
    const { db } = createDb({
      existing: [{ id: 1, effective_from: new Date("2026-11-01T00:00:00Z"), effective_to: new Date("2026-12-31T00:00:00Z") }],
    });
    await expect(caller(["hradmin"], db).create(input)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("workSchedule.list", () => {
  it("limits a leader to their own department and marks the list read-only", async () => {
    const { db, userFindMany } = createDb({ departmentId: 3 });
    const result = await caller(["leader"], db).list({ departmentId: 7 });

    expect(userFindMany.mock.calls[0][0].where.department_id).toBe(3);
    expect(result.canManage).toBe(false);
  });

  it("lets HR see every department and manage", async () => {
    const { db, userFindMany } = createDb();
    const result = await caller(["hradmin"], db).list({});

    expect(userFindMany.mock.calls[0][0].where).not.toHaveProperty("department_id");
    expect(result).toMatchObject({ canManage: true, defaultTime: "08:30", slots: ["07:30", "08:00", "08:30", "09:00", "09:30"] });
  });

  it("refuses staff", async () => {
    const { db } = createDb();
    await expect(caller(["staff"], db).list({})).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

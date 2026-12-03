import { describe, expect, it, vi } from "vitest";
import { userRouter } from "./user";

const createDb = () => {
  const update = vi.fn().mockResolvedValue({});
  const db = {
    user: { findUnique: vi.fn().mockResolvedValue({ id: 7, line_user_id: "U1", line_linked_at: new Date() }), update },
    systemSetting: { findUnique: vi.fn().mockResolvedValue({ setting_value: "true" }) },
  };
  return { db, update };
};

const caller = (roles: string[], db: unknown) =>
  userRouter.createCaller({ session: { user: { id: "9", roles } } as never, db: db as never });

describe("LINE link management", () => {
  it.each(["hradmin", "itadmin", "superadmin"])("lets %s unlink another user's LINE", async (role) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { db, update } = createDb();
    await caller([role], db).unlinkLine({ id: 7 });
    expect(update).toHaveBeenCalledWith({ where: { id: 7 }, data: { line_user_id: null, line_linked_at: null } });
  });

  it.each(["leader", "staff"])("refuses %s unlinking someone else", async (role) => {
    const { db, update } = createDb();
    await expect(caller([role], db).unlinkLine({ id: 7 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(update).not.toHaveBeenCalled();
  });

  it("lets any user unlink their own LINE", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { db, update } = createDb();
    await caller(["staff"], db).unlinkMyLine();
    expect(update).toHaveBeenCalledWith({ where: { id: 9 }, data: { line_user_id: null, line_linked_at: null } });
  });

  it("reports the current user's link without exposing the LINE id", async () => {
    const { db } = createDb();
    const result = await caller(["staff"], db).getMyLineLink();
    expect(result).toMatchObject({ enabled: true, linked: true });
    expect(result).not.toHaveProperty("line_user_id");
  });
});

describe("getMyAccount", () => {
  it("returns only the signed-in user's own account", async () => {
    const findUnique = vi.fn().mockResolvedValue({ name_th: "สมชาย", roles: [{ role: "staff" }] });
    const result = await caller(["staff"], { user: { findUnique } }).getMyAccount();
    expect(findUnique.mock.calls[0][0].where).toEqual({ id: 9 });
    expect(findUnique.mock.calls[0][0].select).not.toHaveProperty("line_user_id");
    expect(result).toMatchObject({ name_th: "สมชาย" });
  });
});

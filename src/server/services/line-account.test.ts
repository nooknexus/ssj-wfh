import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { linkLineAccount } from "./line-account";

type Row = { id: number; line_user_id: string | null };

const createDb = (rows: Row[], updateError?: unknown) => {
  const update = updateError ? vi.fn().mockRejectedValue(updateError) : vi.fn().mockResolvedValue({});
  const findUnique = vi.fn(({ where }: { where: { id?: number; line_user_id?: string } }) =>
    Promise.resolve(
      rows.find((row) => (where.id !== undefined ? row.id === where.id : row.line_user_id === where.line_user_id)) ?? null,
    ),
  );
  return { db: { user: { findUnique, update } } as never, update };
};

describe("linkLineAccount", () => {
  it("links LINE to a user who had none", async () => {
    const { db, update } = createDb([{ id: 5, line_user_id: null }]);
    await expect(linkLineAccount(db, { userId: 5, lineUserId: "U1" })).resolves.toEqual({ status: "linked" });
    expect(update.mock.calls[0][0]).toMatchObject({ where: { id: 5 }, data: { line_user_id: "U1" } });
  });

  it("replaces a different LINE the user had linked", async () => {
    const { db } = createDb([{ id: 5, line_user_id: "U-old" }]);
    await expect(linkLineAccount(db, { userId: 5, lineUserId: "U1" })).resolves.toEqual({ status: "replaced" });
  });

  it("treats linking the same LINE again as linked", async () => {
    const { db } = createDb([{ id: 5, line_user_id: "U1" }]);
    await expect(linkLineAccount(db, { userId: 5, lineUserId: "U1" })).resolves.toEqual({ status: "linked" });
  });

  it("refuses a LINE already linked to someone else", async () => {
    const { db, update } = createDb([
      { id: 5, line_user_id: null },
      { id: 8, line_user_id: "U1" },
    ]);
    await expect(linkLineAccount(db, { userId: 5, lineUserId: "U1" })).resolves.toEqual({ status: "already_linked" });
    expect(update).not.toHaveBeenCalled();
  });

  it("reports a race on the unique index as already linked", async () => {
    const error = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "6" });
    const { db } = createDb([{ id: 5, line_user_id: null }], error);
    await expect(linkLineAccount(db, { userId: 5, lineUserId: "U1" })).resolves.toEqual({ status: "already_linked" });
  });

  it("reports a missing user", async () => {
    const { db } = createDb([]);
    await expect(linkLineAccount(db, { userId: 5, lineUserId: "U1" })).resolves.toEqual({ status: "user_not_found" });
  });
});

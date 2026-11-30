import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { hasAnyRole, WORK_SCHEDULE_VIEW_ROLES } from "@/lib/roles";

export default async function WorkSchedulesLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);

  // HR กำหนดรอบได้ทุกกลุ่มงาน หัวหน้างานดูได้เฉพาะกลุ่มงานตัวเอง (server บังคับซ้ำใน tRPC)
  if (!hasAnyRole(session?.user?.roles, WORK_SCHEDULE_VIEW_ROLES)) {
    redirect("/");
  }

  return children;
}

import Link from "next/link";
import { getServerSession } from "next-auth";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { UnlinkLineButton } from "@/components/auth/unlink-line-button";

/**
 * ผลการเชื่อมบัญชี LINE
 * อยู่ใต้ /login เพื่อเปิดได้แม้แอป LINE พากลับมาเบราว์เซอร์ที่ยังไม่ได้ล็อกอิน
 */

type Outcome = { success: boolean; title: string; message: string };

const OUTCOMES: Record<string, Outcome> = {
  linked: { success: true, title: "เชื่อมบัญชี LINE เรียบร้อย", message: "ครั้งต่อไปกด \"เข้าสู่ระบบด้วย LINE\" ที่หน้าเข้าสู่ระบบได้เลย" },
  replaced: { success: true, title: "เปลี่ยนบัญชี LINE เรียบร้อย", message: "บัญชี LINE เดิมถูกยกเลิกการเชื่อมแล้ว ครั้งต่อไปใช้บัญชี LINE นี้เข้าสู่ระบบ" },
  already_linked: { success: false, title: "บัญชี LINE นี้เชื่อมกับผู้ใช้คนอื่นอยู่แล้ว", message: "กรุณาติดต่อผู้ดูแล HR หรือ IT เพื่อยกเลิกการเชื่อมเดิมก่อน" },
  expired: { success: false, title: "ลิงก์เชื่อมบัญชี LINE หมดอายุ", message: "กรุณากด \"เชื่อมบัญชี LINE\" ที่หน้าตั้งค่าบัญชีอีกครั้ง (ลิงก์ใช้ได้ 10 นาที)" },
  cancelled: { success: false, title: "ยกเลิกการเชื่อมบัญชี LINE", message: "ยังไม่ได้เชื่อมบัญชี LINE กดเชื่อมใหม่ได้ทุกเมื่อที่หน้าตั้งค่าบัญชี" },
  line_disabled: { success: false, title: "ยังไม่เปิดให้ใช้ LINE", message: "ผู้ดูแลระบบยังไม่เปิดการเข้าสู่ระบบด้วย LINE" },
  line_not_configured: { success: false, title: "ยังไม่ได้ตั้งค่า LINE", message: "ยังไม่ได้ตั้งค่า LINE_LOGIN_ ในระบบ กรุณาติดต่อผู้ดูแลระบบ" },
  user_not_found: { success: false, title: "ไม่พบผู้ใช้งาน", message: "ไม่พบบัญชีผู้ใช้ที่จะเชื่อม กรุณาเข้าสู่ระบบแล้วลองใหม่" },
  failed: { success: false, title: "เชื่อมบัญชี LINE ไม่สำเร็จ", message: "LINE ตอบกลับไม่สำเร็จ กรุณากด \"เชื่อมบัญชี LINE\" อีกครั้ง" },
};

export default async function LineLinkedPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const status = typeof params.status === "string" ? params.status : "failed";
  const lineName = typeof params.name === "string" ? params.name.slice(0, 100) : "";
  const outcome = OUTCOMES[status] ?? OUTCOMES.failed;
  const session = await getServerSession(authOptions);
  const isSignedIn = Boolean(session?.user?.id);
  const Icon = outcome.success ? CheckCircle2 : CircleAlert;

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f6f8f7] p-4">
      <Card className="w-full max-w-md gap-0 p-6 sm:p-8 text-center">
        <div
          className={cn(
            "mx-auto flex size-14 items-center justify-center rounded-full",
            outcome.success ? "bg-[#06C755]/10 text-[#06C755]" : "bg-amber-50 text-amber-600",
          )}
        >
          <Icon className="size-7" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-slate-900">{outcome.title}</h1>
        {outcome.success && lineName ? (
          <p className="mt-3 rounded-lg bg-slate-50 px-4 py-2 text-sm text-slate-700">
            บัญชี LINE: <span className="font-semibold">{lineName}</span>
          </p>
        ) : null}
        <p className="mt-3 text-sm text-slate-500">{outcome.message}</p>

        <div className="mt-6 space-y-2">
          <Link href={isSignedIn ? "/account" : "/login"} className={cn(buttonVariants(), "w-full h-11")}>
            {isSignedIn ? "กลับไปหน้าตั้งค่าบัญชี" : "ไปหน้าเข้าสู่ระบบ"}
          </Link>
          {outcome.success && isSignedIn ? <UnlinkLineButton /> : null}
        </div>
        {outcome.success ? (
          <p className="mt-4 text-xs text-slate-400">
            ถ้านี่ไม่ใช่บัญชี LINE ของคุณ ให้ยกเลิกการเชื่อมทันที หรือแจ้งผู้ดูแล HR / IT
          </p>
        ) : null}
      </Card>
    </div>
  );
}

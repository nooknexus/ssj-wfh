"use client";

import { format } from "date-fns";
import { th } from "date-fns/locale";
import { CheckCircle2, Info, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { UnlinkLineButton } from "@/components/auth/unlink-line-button";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";

const Skeleton = ({ className }: { className?: string }) => (
  <div className={cn("animate-pulse rounded-md bg-slate-100", className)} />
);

const startLineLink = () => {
  window.location.href = "/api/auth/line/init?mode=link";
};

function LineAccountCard() {
  const { data: line, isLoading } = trpc.user.getMyLineLink.useQuery();

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-[#06C755] text-white">
            <MessageCircle className="size-4 fill-white" />
          </div>
          <CardTitle>บัญชี LINE</CardTitle>
        </div>
        <CardDescription>เชื่อมบัญชี LINE เพื่อกด &quot;เข้าสู่ระบบด้วย LINE&quot; ที่หน้าเข้าสู่ระบบได้ ไม่ต้องใช้ ProviderID หรือ ThaiD ทุกครั้ง</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading || !line ? (
          <Skeleton className="h-20 w-full" />
        ) : !line.enabled && !line.linked ? (
          <div className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
            <Info className="mt-0.5 size-4 shrink-0 text-slate-400" />
            ผู้ดูแลระบบยังไม่เปิดให้เข้าสู่ระบบด้วย LINE
          </div>
        ) : line.linked ? (
          <>
            <div className="flex items-start gap-3 rounded-lg border border-[#06C755]/30 bg-[#06C755]/5 px-4 py-3">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[#06C755]" />
              <div className="text-sm">
                <p className="font-semibold text-slate-900">เชื่อมบัญชี LINE แล้ว</p>
                {line.linkedAt ? (
                  <p className="text-slate-500">
                    เมื่อ {format(new Date(line.linkedAt), "d MMM yyyy HH:mm น.", { locale: th })}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              {line.enabled ? (
                <Button variant="outline" className="h-11 sm:w-auto" onClick={startLineLink}>
                  เปลี่ยนบัญชี LINE
                </Button>
              ) : null}
              <UnlinkLineButton className="sm:w-auto" />
            </div>
            {!line.enabled ? (
              <p className="text-xs text-slate-500">ตอนนี้ผู้ดูแลระบบปิดการเข้าสู่ระบบด้วย LINE ไว้ชั่วคราว</p>
            ) : null}
          </>
        ) : (
          <>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
              <li>กดปุ่มด้านล่าง ระบบจะพาไปที่ LINE (บนมือถือจะเปิดแอป LINE)</li>
              <li>ยืนยันกับ LINE แล้วระบบจะพากลับมาแสดงชื่อบัญชี LINE ที่เชื่อม</li>
              <li>ครั้งต่อไปกด &quot;เข้าสู่ระบบด้วย LINE&quot; ที่หน้าเข้าสู่ระบบได้เลย</li>
            </ol>
            <Button
              className="h-11 w-full bg-[#06C755] text-white hover:bg-[#05b34c] sm:w-auto"
              onClick={startLineLink}
            >
              <MessageCircle className="mr-2 size-4 fill-white" />
              เชื่อมบัญชี LINE
            </Button>
            <p className="text-xs text-slate-500">ต้องยืนยันกับ LINE ให้เสร็จภายใน 10 นาทีหลังกดปุ่ม</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default function AccountSettingsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">ตั้งค่าบัญชี</h1>
        <p className="mt-1 text-slate-500">ช่องทางเข้าสู่ระบบของคุณ</p>
      </div>

      <LineAccountCard />
    </div>
  );
}

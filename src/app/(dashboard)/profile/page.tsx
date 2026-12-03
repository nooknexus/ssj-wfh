"use client";

import { UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_LABELS, normalizeRoles } from "@/lib/roles";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";

const Skeleton = ({ className }: { className?: string }) => (
  <div className={cn("animate-pulse rounded-md bg-slate-100", className)} />
);

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[160px_1fr] sm:gap-4">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="text-sm font-medium text-slate-900 break-words">{value || "-"}</dd>
    </div>
  );
}

export default function ProfilePage() {
  const { data: account, isLoading } = trpc.user.getMyAccount.useQuery();
  const fullName = [account?.title_th, account?.name_th ?? account?.name_eng].filter(Boolean).join("");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">โปรไฟล์ส่วนตัว</h1>
        <p className="mt-1 text-slate-500">ข้อมูลบัญชีของคุณในระบบ</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <UserRound className="size-4" />
            </div>
            <CardTitle>ข้อมูลบัญชี</CardTitle>
          </div>
          <CardDescription>ข้อมูลจาก MOPH ProviderID / ThaiD ตอนเข้าสู่ระบบ ถ้าไม่ถูกต้องกรุณาติดต่อผู้ดูแลระบบ</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading || !account ? (
            <div className="space-y-3">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-5 w-3/5" />
            </div>
          ) : (
            <dl className="divide-y divide-slate-100">
              <InfoRow label="ชื่อ-นามสกุล" value={fullName} />
              <InfoRow label="ตำแหน่ง" value={account.position} />
              <InfoRow label="กลุ่มงาน" value={account.department?.name} />
              <InfoRow label="หน่วยงาน" value={account.hname} />
              <InfoRow label="อีเมล" value={account.email} />
              <InfoRow
                label="สิทธิ์การใช้งาน"
                value={
                  <span className="flex flex-wrap gap-1">
                    {normalizeRoles(account.roles.map((item) => item.role)).map((role) => (
                      <Badge key={role} className="border-0 bg-emerald-100 text-emerald-700">
                        {ROLE_LABELS[role]}
                      </Badge>
                    ))}
                  </span>
                }
              />
            </dl>
          )}
        </CardContent>
      </Card>

    </div>
  );
}

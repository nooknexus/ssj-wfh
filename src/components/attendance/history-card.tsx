"use client";

import { format } from "date-fns";
import { th } from "date-fns/locale";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/routers/_app";
import { Badge } from "@/components/ui/badge";
import { RemarkButton } from "@/components/attendance/remark-button";

export type HistoryRecord = NonNullable<inferRouterOutputs<AppRouter>["attendance"]["getHistory"]>[number];

export const WORK_TYPE_LABELS: Record<string, string> = {
  office: "Office",
  wfh: "WFH",
  onsite: "Onsite",
  official_trip: "ไปราชการ",
};

const timeOrDash = (value: Date | string | null) => (value ? format(new Date(value), "HH:mm") : "-");

/** ประวัติการลงเวลาหนึ่งวันแบบการ์ด สำหรับจอมือถือ */
export function HistoryCard({ record }: { record: HistoryRecord }) {
  const isLate = record.status !== "on_time";
  return (
    <li className="space-y-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">
            {format(new Date(record.date), "EEEEที่ d MMM yy", { locale: th })}
          </p>
          <Badge variant="outline" className="mt-1 bg-white font-normal text-slate-600">
            {WORK_TYPE_LABELS[record.work_type] ?? record.work_type}
          </Badge>
        </div>
        <Badge
          className={
            isLate
              ? "shrink-0 border-0 bg-rose-100 text-rose-700 hover:bg-rose-100"
              : "shrink-0 border-0 bg-emerald-100 text-emerald-700 hover:bg-emerald-100"
          }
        >
          {isLate ? "สาย" : "ปกติ"}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl bg-slate-50 px-3 py-2">
          <p className="text-[11px] text-slate-500">เวลาเข้า</p>
          <p className="text-lg font-bold tabular-nums text-slate-900">{timeOrDash(record.check_in_time)}</p>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2">
          <p className="text-[11px] text-slate-500">เวลาออก</p>
          <p className="text-lg font-bold tabular-nums text-slate-900">{timeOrDash(record.check_out_time)}</p>
        </div>
      </div>

      {record.tasks && (
        <div>
          <p className="text-[11px] text-slate-500">รายละเอียดงาน</p>
          <p className="line-clamp-3 whitespace-pre-line text-sm text-slate-700">{record.tasks}</p>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-slate-500">หมายเหตุ</p>
        <RemarkButton record={record} />
      </div>
    </li>
  );
}

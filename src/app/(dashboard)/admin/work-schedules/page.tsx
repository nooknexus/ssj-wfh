"use client";

import { useState } from "react";
import { format } from "date-fns";
import { th } from "date-fns/locale";
import { toast } from "sonner";
import { CalendarClock, Info, Plus, Search, Trash2 } from "lucide-react";
import { trpc } from "@/trpc/client";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/routers/_app";
import { formatThaiFullName } from "@/lib/person-name";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type ScheduleList = inferRouterOutputs<AppRouter>["workSchedule"]["list"];
type ScheduleUser = ScheduleList["users"][number];
type Schedule = ScheduleUser["schedules"][number];

const thaiDate = (value: Date | string) => format(new Date(value), "d MMM yy", { locale: th });
const todayInput = () => format(new Date(), "yyyy-MM-dd");
const displayName = (user: { title_th: string | null; name_th: string | null; name_eng: string | null; id: number }) =>
  formatThaiFullName(user.title_th, user.name_th) || user.name_eng?.trim() || `#${user.id}`;

const describeSpan = (schedule: Pick<Schedule, "effective_from" | "effective_to">) =>
  schedule.effective_to
    ? `${thaiDate(schedule.effective_from)} – ${thaiDate(schedule.effective_to)}`
    : `ตั้งแต่ ${thaiDate(schedule.effective_from)} (ไม่มีกำหนดสิ้นสุด)`;

export default function WorkSchedulesPage() {
  const [search, setSearch] = useState("");
  const [departmentId, setDepartmentId] = useState("all");
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);

  const { data: settings } = trpc.systemSetting.getAll.useQuery();
  const { data: departments } = trpc.department.getAll.useQuery();
  const { data, isLoading } = trpc.workSchedule.list.useQuery({
    search: search.trim() || undefined,
    departmentId: departmentId === "all" ? undefined : Number(departmentId),
  });

  const enabled = settings?.allow_flexible_hours === "true";
  const canManage = Boolean(data?.canManage) && enabled;
  const selectedUser = data?.users.find((user) => user.id === selectedUserId) ?? null;
  const flexibleCount = data?.users.filter((user) => user.current).length ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900">
          <CalendarClock className="h-6 w-6 text-emerald-600" />
          เวลาเริ่มงานรายบุคคล
        </h1>
        <p className="text-sm text-slate-500">
          กำหนดรอบเข้างานเหลื่อมเวลา ผู้ที่มีรอบจะนับสายและนับ 8 ชั่วโมงจากเวลาของตัวเอง ผู้ที่ไม่มีรอบใช้เวลาเริ่มงาน{" "}
          {data?.defaultTime ?? "08:30"} น.
        </p>
      </div>

      {!enabled && (
        <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          ยังไม่ได้เปิด &quot;อนุญาตให้เข้างานเหลื่อมเวลา&quot; ในหน้าตั้งค่าระบบ จึงดูได้อย่างเดียว รอบที่กำหนดไว้แล้วยังมีผลกับวันในช่วงที่กำหนด
        </div>
      )}

      <Card className="border-slate-200">
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                className="pl-9"
                placeholder="ค้นหาชื่อหรือตำแหน่ง"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            {data?.canManage && (
              <Select value={departmentId} onValueChange={(value) => setDepartmentId(value || "all")}>
                <SelectTrigger className="w-full sm:w-64">
                  <SelectValue placeholder="ทุกกลุ่มงาน">
                    {departmentId === "all"
                      ? "ทุกกลุ่มงาน"
                      : departments?.find((department) => department.id.toString() === departmentId)?.name || "ทุกกลุ่มงาน"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">ทุกกลุ่มงาน</SelectItem>
                  {departments?.map((department) => (
                    <SelectItem key={department.id} value={department.id.toString()}>
                      {department.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <p className="text-xs text-slate-500">
            {data ? `${data.users.length} คน · มีรอบเหลื่อมเวลาวันนี้ ${flexibleCount} คน` : " "}
          </p>

          <div className="overflow-x-auto rounded-xl border border-slate-100">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/60">
                  <TableHead>ชื่อ-สกุล</TableHead>
                  <TableHead className="hidden md:table-cell">กลุ่มงาน</TableHead>
                  <TableHead>เวลาเริ่มงานวันนี้</TableHead>
                  <TableHead className="hidden lg:table-cell">ช่วงวันที่มีผล</TableHead>
                  <TableHead className="text-right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center text-slate-400">กำลังโหลดข้อมูล...</TableCell>
                  </TableRow>
                ) : !data?.users.length ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center text-slate-400">ไม่พบผู้ใช้งาน</TableCell>
                  </TableRow>
                ) : (
                  data.users.map((user) => (
                    <TableRow key={user.id} className="hover:bg-slate-50/50">
                      <TableCell>
                        <div className="font-medium text-slate-800">{displayName(user)}</div>
                        <div className="text-xs text-slate-500">{user.position || "-"}</div>
                      </TableCell>
                      <TableCell className="hidden text-sm text-slate-600 md:table-cell">{user.department?.name ?? "-"}</TableCell>
                      <TableCell>
                        {user.current ? (
                          <Badge className="border-none bg-sky-100 font-semibold text-sky-800">
                            {user.current.start_time} น. (เหลื่อมเวลา)
                          </Badge>
                        ) : (
                          <span className="text-sm text-slate-500">{data.defaultTime} น. (ปกติ)</span>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-sm text-slate-600 lg:table-cell">
                        {user.current ? describeSpan(user.current) : "-"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" onClick={() => setSelectedUserId(user.id)}>
                          {canManage ? "จัดการ" : "ดูประวัติ"}
                          {user.schedules.length > 0 && (
                            <span className="ml-1 text-xs text-slate-400">({user.schedules.length})</span>
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <ScheduleDialog
        user={selectedUser}
        canManage={canManage}
        slots={data?.slots ?? []}
        defaultTime={data?.defaultTime ?? "08:30"}
        onClose={() => setSelectedUserId(null)}
      />
    </div>
  );
}

function ScheduleDialog({
  user,
  canManage,
  slots,
  defaultTime,
  onClose,
}: {
  user: ScheduleUser | null;
  canManage: boolean;
  slots: string[];
  defaultTime: string;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const [startTime, setStartTime] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(todayInput());
  const [effectiveTo, setEffectiveTo] = useState("");
  const [note, setNote] = useState("");
  const [endingId, setEndingId] = useState<number | null>(null);
  const [endDate, setEndDate] = useState(todayInput());

  const refresh = () => {
    utils.workSchedule.list.invalidate();
    utils.attendance.invalidate();
  };
  const onError = (error: { message: string }) => toast.error(error.message);

  const createMutation = trpc.workSchedule.create.useMutation({
    onSuccess: () => {
      toast.success("บันทึกรอบเวลาเรียบร้อยแล้ว");
      setStartTime("");
      setEffectiveTo("");
      setNote("");
      refresh();
    },
    onError,
  });
  const endMutation = trpc.workSchedule.end.useMutation({
    onSuccess: () => {
      toast.success("สิ้นสุดรอบเวลาเรียบร้อยแล้ว");
      setEndingId(null);
      refresh();
    },
    onError,
  });
  const deleteMutation = trpc.workSchedule.delete.useMutation({
    onSuccess: () => {
      toast.success("ลบรอบเวลาเรียบร้อยแล้ว");
      refresh();
    },
    onError,
  });

  const handleCreate = () => {
    if (!user || !startTime || !effectiveFrom) {
      toast.error("กรุณาเลือกเวลาเริ่มงานและวันเริ่มมีผล");
      return;
    }
    createMutation.mutate({
      userId: user.id,
      startTime,
      effectiveFrom,
      effectiveTo: effectiveTo || null,
      note: note.trim() || undefined,
    });
  };

  const handleDelete = (schedule: Schedule) => {
    if (confirm(`ลบรอบ ${schedule.start_time} น. (${describeSpan(schedule)})?\nใช้กรณีบันทึกผิด วันในช่วงนี้จะกลับไปใช้เวลาเริ่มงาน ${defaultTime} น.`)) {
      deleteMutation.mutate({ id: schedule.id });
    }
  };

  return (
    <Dialog open={user !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{user ? displayName(user) : ""}</DialogTitle>
          <DialogDescription>
            {user?.position || "-"} · {user?.department?.name ?? "ไม่ระบุกลุ่มงาน"}
          </DialogDescription>
        </DialogHeader>

        {canManage && (
          <div className="space-y-3 rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
            <p className="text-sm font-semibold text-slate-800">กำหนดรอบใหม่</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs">เวลาเริ่มงาน</Label>
                <Select value={startTime} onValueChange={(value) => setStartTime(value || "")}>
                  <SelectTrigger className="w-full bg-white">
                    <SelectValue placeholder="เลือกรอบ">{startTime ? `${startTime} น.` : "เลือกรอบ"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {slots.map((slot) => (
                      <SelectItem key={slot} value={slot}>
                        {slot} น.
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="effective_from" className="text-xs">เริ่มมีผล</Label>
                <Input
                  id="effective_from"
                  type="date"
                  className="bg-white"
                  value={effectiveFrom}
                  onChange={(event) => setEffectiveFrom(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="effective_to" className="text-xs">สิ้นสุด (ไม่ระบุได้)</Label>
                <Input
                  id="effective_to"
                  type="date"
                  className="bg-white"
                  value={effectiveTo}
                  min={effectiveFrom}
                  onChange={(event) => setEffectiveTo(event.target.value)}
                />
              </div>
            </div>
            <Input
              placeholder="หมายเหตุ เช่น เลขที่คำสั่ง (ไม่บังคับ)"
              className="bg-white"
              maxLength={255}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500">ตั้งย้อนหลังได้ รอบเดิมที่ไม่มีวันสิ้นสุดจะถูกปิดให้วันก่อนรอบใหม่</p>
              <Button
                size="sm"
                className="shrink-0 bg-emerald-600 hover:bg-emerald-700"
                onClick={handleCreate}
                disabled={createMutation.isPending}
              >
                <Plus className="mr-1 h-4 w-4" />
                {createMutation.isPending ? "กำลังบันทึก..." : "บันทึกรอบ"}
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <p className="text-sm font-semibold text-slate-800">ประวัติรอบเวลา</p>
          {!user?.schedules.length ? (
            <p className="rounded-lg bg-slate-50 p-4 text-center text-sm text-slate-500">
              ยังไม่มีรอบเหลื่อมเวลา ใช้เวลาเริ่มงาน {defaultTime} น.
            </p>
          ) : (
            user.schedules.map((schedule) => {
              const isCurrent = user.current?.id === schedule.id;
              return (
                <div key={schedule.id} className="space-y-2 rounded-lg border border-slate-100 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-800">{schedule.start_time} น.</span>
                        {isCurrent && <Badge className="border-none bg-sky-100 text-sky-800">ใช้อยู่วันนี้</Badge>}
                      </div>
                      <p className="text-xs text-slate-600">{describeSpan(schedule)}</p>
                      {schedule.note && <p className="text-xs text-slate-500">หมายเหตุ: {schedule.note}</p>}
                      <p className="text-[11px] text-slate-400">
                        บันทึกโดย {schedule.creator ? formatThaiFullName(schedule.creator.title_th, schedule.creator.name_th) || "-" : "-"} เมื่อ{" "}
                        {thaiDate(schedule.created_at)}
                      </p>
                    </div>
                    {canManage && (
                      <div className="flex gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEndingId(endingId === schedule.id ? null : schedule.id);
                            setEndDate(todayInput());
                          }}
                        >
                          สิ้นสุดรอบ
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          onClick={() => handleDelete(schedule)}
                          disabled={deleteMutation.isPending}
                          aria-label="ลบรอบเวลา"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                  {endingId === schedule.id && (
                    <div className="flex flex-wrap items-end gap-2 rounded-md bg-slate-50 p-2">
                      <div className="space-y-1">
                        <Label htmlFor={`end-${schedule.id}`} className="text-xs">ใช้รอบนี้ถึงวันที่</Label>
                        <Input
                          id={`end-${schedule.id}`}
                          type="date"
                          className="h-8 bg-white"
                          value={endDate}
                          onChange={(event) => setEndDate(event.target.value)}
                        />
                      </div>
                      <Button
                        size="sm"
                        onClick={() => endMutation.mutate({ id: schedule.id, effectiveTo: endDate })}
                        disabled={!endDate || endMutation.isPending}
                      >
                        ยืนยัน
                      </Button>
                      <p className="w-full text-[11px] text-slate-500">หลังวันนี้กลับไปใช้เวลาเริ่มงาน {defaultTime} น.</p>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";

/** ปุ่มยกเลิกการเชื่อม LINE ของผู้ใช้ปัจจุบัน (ยืนยันก่อน) */
export function UnlinkLineButton({ onUnlinked, className }: { onUnlinked?: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const utils = trpc.useUtils();
  const unlink = trpc.user.unlinkMyLine.useMutation({
    onSuccess: async () => {
      await utils.user.getMyLineLink.invalidate();
      setOpen(false);
      setDone(true);
      toast.success("ยกเลิกการเชื่อมบัญชี LINE แล้ว");
      onUnlinked?.();
    },
    onError: (error) => toast.error(error.message),
  });

  if (done) {
    return <p className="text-sm text-slate-500">ยกเลิกการเชื่อมบัญชี LINE แล้ว</p>;
  }

  return (
    <>
      <Button variant="outline" className={cn("w-full h-11 border-rose-200 text-rose-600 hover:bg-rose-50", className)} onClick={() => setOpen(true)}>
        ยกเลิกการเชื่อม LINE
      </Button>
      <UnlinkLineDialog open={open} onOpenChange={setOpen} pending={unlink.isPending} onConfirm={() => unlink.mutate()} />
    </>
  );
}

export function UnlinkLineDialog({
  open,
  onOpenChange,
  pending,
  onConfirm,
  description = "หลังยกเลิกจะเข้าสู่ระบบด้วย LINE ไม่ได้ จนกว่าจะเชื่อมบัญชีใหม่",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  onConfirm: () => void;
  description?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ยกเลิกการเชื่อมบัญชี LINE?</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} autoFocus>
            ยกเลิก
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={pending}>
            ยกเลิกการเชื่อม
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

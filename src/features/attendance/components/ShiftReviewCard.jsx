// HR / admin: punches whose punch-in matched no shift. HR puts each on a shift (the attendance date, late minutes,
// hours and overtime are recomputed against it) or accepts it as it is. Hidden when nothing is waiting or the
// user may not see the punch list.
// API: GET /attendance/punches?review=true · POST /attendance/punches/{id}/review { shift_id?, note }
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { attendanceApi } from "@/api/attendanceApi";
import SuperAdmin_shift from "@/api/shift";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatAmPm, formatTimeRange } from "@/components/common/AmPmTimeInput";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { listOf } from "@/features/employees/data/useEmployeeJobOptions";
import { apiError, itemsOf } from "@/features/attendance/components/RegularisationPieces";

const hhmm = (t) => formatAmPm(t);
const AS_IS = "__as_is__";

export function ShiftReviewCard() {
  const [items, setItems] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [forbidden, setForbidden] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState("");

  const load = useCallback(async () => {
    try {
      setItems(itemsOf(await attendanceApi.listPunches({ review: true, page: 1, limit: 50 })));
    } catch (err) {
      if (err?.response?.status === 403) setForbidden(true);
    }
  }, []);

  useEffect(() => {
    load();
    SuperAdmin_shift.getAll({ page: 1, page_size: 100 })
      .then((res) =>
        setShifts(
          listOf(res)
            .filter((s) => s.is_active !== false)
            .map((s) => ({
              id: String(s.id),
              name: s.shift_name ?? s.name ?? "Shift",
              start: String(s.start_time ?? "").slice(0, 5),
              end: String(s.end_time ?? "").slice(0, 5),
            })),
        ),
      )
      .catch(() => {});
  }, [load]);

  const set = (id, patch) => setForm((f) => ({ ...f, [id]: { ...f[id], ...patch } }));

  const review = async (p) => {
    const f = form[p.id] ?? {};
    const shiftId = f.shiftId && f.shiftId !== AS_IS ? f.shiftId : null;
    setSaving(p.id);
    try {
      await attendanceApi.reviewPunch(p.id, { shift_id: shiftId, note: (f.note ?? "").trim() });
      toast.success(shiftId ? "Punch moved to the shift" : "Punch accepted as it is");
      await load();
    } catch (err) {
      const { fields, general, status } = apiError(err);
      toast.error(
        status === 423
          ? "Attendance for that month is locked"
          : fields.note || fields.shift_id || general,
      );
    } finally {
      setSaving("");
    }
  };

  if (forbidden || items.length === 0) return null;

  return (
    <Card className="shadow-card">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <AlertTriangle className="h-4 w-4 text-amber-600" /> Punches that matched no shift
          <Badge variant="outline" className="ml-auto">
            {items.length} awaiting review
          </Badge>
        </div>
        <p className="text-muted-foreground text-xs">
          Put each punch on the shift the employee worked, or accept it as it is. Payroll shows a
          warning for every punch still waiting here.
        </p>
        {items.map((p) => (
          <div
            key={p.id}
            className="border-border flex flex-wrap items-end gap-2 rounded-lg border p-2 text-xs"
          >
            <div className="min-w-[200px] flex-1">
              <div className="font-semibold">
                {p.employee_name} <span className="text-muted-foreground">· {p.employee_code}</span>
              </div>
              <div className="text-muted-foreground">
                {p.date} · in {hhmm(p.in_time)}
                {p.out_time
                  ? ` · out ${hhmm(p.out_time)}${p.out_date && p.out_date > p.date ? " (next day)" : ""}`
                  : " · still in"}
                {" · "}
                {p.source}
              </div>
              {p.review_reason && <div className="text-amber-700">{p.review_reason}</div>}
            </div>
            <Select
              value={form[p.id]?.shiftId ?? ""}
              onValueChange={(v) => set(p.id, { shiftId: v })}
            >
              <SelectTrigger className="h-8 w-full sm:w-56">
                <SelectValue placeholder="Put on shift…" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AS_IS}>Accept as it is</SelectItem>
                {shifts.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} · {formatTimeRange(s.start, s.end)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              className="h-8 min-w-0 flex-1"
              placeholder="Note (required)"
              value={form[p.id]?.note ?? ""}
              onChange={(e) => set(p.id, { note: e.target.value })}
            />
            <Button
              size="sm"
              variant="outline"
              className="h-8"
              disabled={!!saving || !form[p.id]?.shiftId || !form[p.id]?.note?.trim()}
              onClick={() => review(p)}
            >
              {saving === p.id ? "Saving…" : "Save review"}
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export default ShiftReviewCard;

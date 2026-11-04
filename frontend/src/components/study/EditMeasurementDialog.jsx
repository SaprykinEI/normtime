import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toLocalInput } from "@/lib/format";

const F = ({ label, children }) => <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;

export default function EditMeasurementDialog({ measurement: m, categories, onClose, onSave }) {
  const [f, setF] = useState({});
  const [error, setError] = useState("");
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));

  useEffect(() => {
    if (m) {
      setF({ category_id: m.category_id, operation: m.operation || "", unit: m.unit, volume: m.volume ?? "",
        comment: m.comment || "", start: toLocalInput(m.start_at), end: toLocalInput(m.end_at) });
      setError("");
    }
  }, [m]);

  const save = (e) => {
    e.preventDefault();
    const v = String(f.volume).replace(",", ".").trim();
    if (v !== "" && (Number.isNaN(Number(v)) || Number(v) < 0)) return setError("Объём должен быть неотрицательным числом");
    if (!f.unit.trim()) return setError("Укажите единицу измерения");
    if (!f.start) return setError("Укажите время начала");
    const start = new Date(f.start);
    const end = f.end ? new Date(f.end) : null;
    if (m.end_at && !end) return setError("Укажите время окончания");
    if (end && end <= start) return setError("Время окончания должно быть позже времени начала");
    onSave({
      category_id: f.category_id, operation: f.operation, unit: f.unit, comment: f.comment,
      ...(v === "" ? { clear_volume: true } : { volume: Number(v) }),
      ...(f.start !== toLocalInput(m.start_at) ? { start_at: start.toISOString() } : {}),
      ...(m.end_at && f.end !== toLocalInput(m.end_at) ? { end_at: end.toISOString() } : {}),
    });
  };

  return (
    <Dialog open={!!m} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-white max-w-lg max-h-[90vh] overflow-y-auto" data-testid="edit-measurement-dialog">
        <DialogHeader><DialogTitle>Редактирование замера № {m?.number}</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <F label="Тип процесса">
            <Select value={f.category_id} onValueChange={(v) => setF((p) => ({ ...p, category_id: v }))}>
              <SelectTrigger data-testid="edit-category-select"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-white">
                {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </F>
          <F label="Наименование операции"><Input value={f.operation || ""} onChange={set("operation")} data-testid="edit-operation-input" /></F>
          <div className="grid grid-cols-2 gap-3">
            <F label="Начало"><Input type="datetime-local" step="1" value={f.start || ""} onChange={set("start")} data-testid="edit-start-input" /></F>
            <F label="Окончание">
              <Input type="datetime-local" step="1" value={f.end || ""} onChange={set("end")} disabled={!m?.end_at} data-testid="edit-end-input" />
            </F>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <F label="Объём"><Input inputMode="decimal" value={f.volume} onChange={set("volume")} data-testid="edit-volume-input" /></F>
            <F label="Ед. изм."><Input value={f.unit || ""} onChange={set("unit")} data-testid="edit-unit-input" /></F>
          </div>
          <F label="Комментарий"><Input value={f.comment || ""} onChange={set("comment")} data-testid="edit-comment-input" /></F>
          {error && <p className="text-sm text-red-600" data-testid="edit-error">{error}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} data-testid="edit-cancel-button">Отмена</Button>
            <Button type="submit" className="bg-slate-900 hover:bg-slate-800" data-testid="edit-save-button">Сохранить</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

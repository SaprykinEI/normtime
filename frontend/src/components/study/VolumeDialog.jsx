import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtHMS, fmtTime } from "@/lib/format";

export default function VolumeDialog({ measurement: m, categories, onClose, onSave }) {
  const [volume, setVolume] = useState("");
  const [operation, setOperation] = useState("");
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const cat = categories.find((c) => c.id === m?.category_id);
  const isMain = cat?.kind === "main";

  useEffect(() => {
    if (m) {
      setVolume(m.volume ?? "");
      setOperation(m.operation || "");
      setComment(m.comment || "");
      setError("");
    }
  }, [m]);

  const save = (e) => {
    e.preventDefault();
    const v = String(volume).replace(",", ".").trim();
    if (v !== "" && (Number.isNaN(Number(v)) || Number(v) < 0)) {
      setError("Объём должен быть неотрицательным числом");
      return;
    }
    if (v === "" && isMain) {
      setError("Для основной работы укажите выполненный объём (можно 0)");
      return;
    }
    onSave({ operation, comment, ...(v === "" ? { clear_volume: true } : { volume: Number(v) }) });
  };

  return (
    <Dialog open={!!m} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-white max-w-md" data-testid="volume-dialog">
        <DialogHeader>
          <DialogTitle>Замер № {m?.number} завершён</DialogTitle>
          <DialogDescription>
            {cat?.name} · {fmtTime(m?.start_at)} — {fmtTime(m?.end_at)} · <span className="mono">{fmtHMS(m?.duration_sec)}</span>
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Фактически выполненный объём, {m?.unit}{isMain ? " *" : ""}</Label>
            <Input autoFocus inputMode="decimal" value={volume} onChange={(e) => setVolume(e.target.value)}
              className="text-2xl h-14 mono" placeholder="0" data-testid="volume-input" />
            {!isMain && <p className="text-xs text-slate-500">Для этого типа процесса объём необязателен.</p>}
            {error && <p className="text-xs text-red-600" data-testid="volume-error">{error}</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Наименование операции</Label>
            <Input value={operation} onChange={(e) => setOperation(e.target.value)} maxLength={200} data-testid="volume-operation-input" />
          </div>
          <div className="space-y-1.5">
            <Label>Комментарий</Label>
            <Input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} data-testid="volume-comment-input" />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose} data-testid="volume-skip-button">Указать позже</Button>
            <Button type="submit" className="bg-slate-900 hover:bg-slate-800" data-testid="volume-save-button">Сохранить</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

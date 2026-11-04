import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import EditMeasurementDialog from "@/components/study/EditMeasurementDialog";
import { CategoryIcon, fmtHMS, fmtNum, fmtTime, useNow } from "@/lib/format";

const CatBadge = ({ cat }) => (
  <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-md border whitespace-nowrap"
    style={{ color: cat?.color || "#64748B", background: `${cat?.color || "#64748B"}12`, borderColor: `${cat?.color || "#64748B"}40` }}>
    <CategoryIcon icon={cat?.icon} className="h-3.5 w-3.5" />{cat?.name || "Удалённая категория"}
  </span>
);

const HEAD = ["№", "Тип процесса", "Операция", "Начало", "Окончание", "Длительность", "Объём", "Ед.", "Произв./ч", "Комментарий", ""];

const Row = ({ m, cat, now, onEdit, onDelete }) => {
  const dur = m.end_at ? m.duration_sec : (now - Date.parse(m.start_at)) / 1000;
  const prod = cat?.kind === "main" && m.volume != null && m.duration_sec > 0 ? m.volume / (m.duration_sec / 3600) : null;
  return (
    <tr className={`border-b border-slate-100 hover:bg-slate-50/70 ${!m.end_at ? "bg-red-50/40" : ""}`} data-testid={`measurement-row-${m.number}`}>
      <td className="px-3 py-2.5 mono text-slate-500">{m.number}</td>
      <td className="px-3 py-2.5"><CatBadge cat={cat} /></td>
      <td className="px-3 py-2.5 text-slate-800 min-w-[140px]">{m.operation || <span className="text-slate-400">—</span>}</td>
      <td className="px-3 py-2.5 mono">{fmtTime(m.start_at)}</td>
      <td className="px-3 py-2.5 mono">{m.end_at ? fmtTime(m.end_at) : <span className="text-red-600 font-semibold">идёт…</span>}</td>
      <td className="px-3 py-2.5 mono font-semibold" data-testid={`measurement-duration-${m.number}`}>{fmtHMS(dur)}</td>
      <td className="px-3 py-2.5 mono" data-testid={`measurement-volume-${m.number}`}>
        {m.volume != null ? fmtNum(m.volume, 3) : m.end_at && cat?.kind === "main" ? <span className="text-amber-600">не указан</span> : "—"}
      </td>
      <td className="px-3 py-2.5 text-slate-600">{m.unit}</td>
      <td className="px-3 py-2.5 mono" data-testid={`measurement-prod-${m.number}`}>{fmtNum(prod, 2)}</td>
      <td className="px-3 py-2.5 text-slate-600 max-w-[220px] truncate" title={m.comment}>{m.comment || "—"}</td>
      <td className="px-3 py-2.5">
        <div className="flex gap-1 justify-end">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onEdit(m)} data-testid={`edit-measurement-${m.number}`}><Pencil className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-red-600 hover:text-red-700" onClick={() => onDelete(m)} data-testid={`delete-measurement-${m.number}`}><Trash2 className="h-4 w-4" /></Button>
        </div>
      </td>
    </tr>
  );
};

export default function MeasurementsTable({ measurements, categories, offset, actions }) {
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const hasActive = measurements.some((m) => !m.end_at);
  const now = useNow(offset, hasActive);
  const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const rows = filter === "all" ? measurements : measurements.filter((m) => m.category_id === filter);

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm" data-testid="measurements-section">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 border-b border-slate-100">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Таблица замеров</h2>
          <p className="text-xs text-slate-500">Показано {rows.length} из {measurements.length}. Изменения автоматически пересчитывают итоги.</p>
        </div>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-full sm:w-64" data-testid="measurements-filter-select"><SelectValue /></SelectTrigger>
          <SelectContent className="bg-white">
            <SelectItem value="all">Все типы процессов</SelectItem>
            {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="measurements-table">
          <thead>
            <tr className="bg-slate-50 text-left">
              {HEAD.map((h, i) => <th key={i} className="px-3 py-2.5 caption whitespace-nowrap">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => <Row key={m.id} m={m} cat={catMap[m.category_id]} now={now} onEdit={setEditing} onDelete={setDeleting} />)}
            {rows.length === 0 && (
              <tr><td colSpan={HEAD.length} className="px-3 py-10 text-center text-slate-500" data-testid="measurements-empty">Замеров пока нет.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <EditMeasurementDialog measurement={editing} categories={categories} onClose={() => setEditing(null)}
        onSave={async (body) => { if (await actions.update(editing.id, body)) setEditing(null); }} />
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent className="bg-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить замер № {deleting?.number}?</AlertDialogTitle>
            <AlertDialogDescription>Действие нельзя отменить. Итоговые показатели будут пересчитаны.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="delete-measurement-cancel">Отмена</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 hover:bg-red-700" data-testid="delete-measurement-confirm"
              onClick={() => { actions.remove(deleting.id); setDeleting(null); }}>Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

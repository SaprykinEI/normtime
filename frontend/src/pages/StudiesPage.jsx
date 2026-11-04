import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Search, Eye, Play, Copy, Trash2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useApi, errMsg } from "@/lib/api";
import { fmtDate, fmtHM, fmtHMS, STATUS } from "@/lib/format";

const StudyCard = ({ s, onOpen, onContinue, onCopy, onDelete }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-4 hover:border-slate-300 transition-colors" data-testid="history-study-item">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="font-semibold text-slate-900 truncate" data-testid="history-employee">{s.employee_name}</div>
        <div className="text-sm text-slate-500 truncate">{s.title}</div>
      </div>
      {s.has_active
        ? <span className="text-xs font-semibold px-2 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">Идёт замер</span>
        : <span className={`text-xs font-semibold px-2 py-1 rounded-full border whitespace-nowrap ${STATUS[s.status].cls}`}>{STATUS[s.status].label}</span>}
    </div>
    <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
      <div><div className="caption">Дата</div><div className="mono">{fmtDate(s.date)}</div></div>
      <div><div className="caption">Подразделение</div><div className="truncate">{s.department || "—"}</div></div>
      <div><div className="caption">Замеров</div><div className="mono">{s.measurement_count}</div></div>
      <div><div className="caption">Время / смена</div><div className="mono">{fmtHMS(s.total_sec)} / {fmtHM(s.shift_minutes * 60)}</div></div>
    </div>
    <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100 mt-auto pt-4">
      <Button size="sm" variant="outline" onClick={onOpen} data-testid={`history-open-${s.id}`}><Eye className="h-4 w-4 mr-1.5" />Результаты</Button>
      <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={onContinue} data-testid={`history-continue-${s.id}`}><Play className="h-4 w-4 mr-1.5" />Продолжить</Button>
      <Button size="icon" variant="ghost" className="h-9 w-9" onClick={onCopy} title="Создать копию" data-testid={`history-copy-${s.id}`}><Copy className="h-4 w-4" /></Button>
      <Button size="icon" variant="ghost" className="h-9 w-9 text-red-600" onClick={onDelete} title="Удалить" data-testid={`history-delete-${s.id}`}><Trash2 className="h-4 w-4" /></Button>
    </div>
  </div>
);

export default function StudiesPage() {
  const api = useApi();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [date, setDate] = useState("");
  const [department, setDepartment] = useState("");
  const [items, setItems] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      api.get("/studies", { params: { q, date, department } }).then((r) => setItems(r.data)).catch((e) => toast.error(errMsg(e)));
    }, 250);
    return () => clearTimeout(t);
  }, [api, q, date, department, tick]);

  const reload = () => setTick((t) => t + 1);

  const cont = async (s) => {
    try {
      if (s.status === "completed") await api.post(`/studies/${s.id}/reopen`);
      navigate(`/studies/${s.id}`);
    } catch (e) { toast.error(errMsg(e)); }
  };
  const copy = async (s) => {
    try {
      await api.post(`/studies/${s.id}/copy`);
      toast.success("Создана копия исследования");
      reload();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async () => {
    try {
      await api.delete(`/studies/${deleting.id}`);
      toast.success("Исследование удалено");
      setDeleting(null);
      reload();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const filtered = q || date || department;

  return (
    <div className="space-y-6 fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="caption">История</div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 mt-1">Исследования</h1>
        </div>
        <Button asChild className="bg-slate-900 hover:bg-slate-800"><Link to="/" data-testid="history-new-button"><Plus className="h-4 w-4 mr-1.5" />Новое исследование</Link></Button>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid sm:grid-cols-[1fr_180px_220px_auto] gap-3">
        <div className="relative">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по сотруднику, названию" className="pl-9" data-testid="history-search-input" />
        </div>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid="history-date-input" />
        <Input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Подразделение" data-testid="history-department-input" />
        <Button variant="ghost" disabled={!filtered} onClick={() => { setQ(""); setDate(""); setDepartment(""); }} data-testid="history-reset-button"><X className="h-4 w-4 mr-1" />Сбросить</Button>
      </div>
      {items === null && <div className="text-slate-500">Загрузка…</div>}
      {items?.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500" data-testid="history-empty">
          {filtered ? "Ничего не найдено по заданным условиям." : "Исследований пока нет."}
        </div>
      )}
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {items?.map((s) => (
          <StudyCard key={s.id} s={s} onOpen={() => navigate(`/studies/${s.id}?tab=norms`)} onContinue={() => cont(s)}
            onCopy={() => copy(s)} onDelete={() => setDeleting(s)} />
        ))}
      </div>
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent className="bg-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить исследование?</AlertDialogTitle>
            <AlertDialogDescription>«{deleting?.title}» и все его замеры ({deleting?.measurement_count}) будут удалены без возможности восстановления.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="history-delete-cancel">Отмена</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 hover:bg-red-700" onClick={remove} data-testid="history-delete-confirm">Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

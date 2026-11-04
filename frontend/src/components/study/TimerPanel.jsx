import { useEffect, useMemo, useState } from "react";
import { Play, Square, ArrowRightLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CategoryIcon, KINDS, fmtHMS, fmtTime, useNow } from "@/lib/format";

const CategoryPicker = ({ categories, value, onChange }) => (
  <div className="grid grid-cols-2 gap-2" data-testid="category-picker">
    {categories.map((c) => {
      const sel = c.id === value;
      return (
        <button key={c.id} type="button" onClick={() => onChange(c.id)} data-testid={`category-option-${c.kind}-${c.order}`}
          className="flex items-center gap-2.5 rounded-lg border-2 p-3 text-left transition-colors"
          style={{ borderColor: sel ? c.color : "#E2E8F0", background: sel ? `${c.color}14` : "#fff" }}>
          <span className="h-8 w-8 rounded-md flex items-center justify-center flex-shrink-0" style={{ background: `${c.color}22` }}>
            <CategoryIcon icon={c.icon} style={{ color: c.color }} />
          </span>
          <span className="text-sm font-medium text-slate-800 leading-tight">{c.name}</span>
        </button>
      );
    })}
  </div>
);

const TimerDisplay = ({ active, category, offset }) => {
  const now = useNow(offset, !!active);
  const elapsed = active ? (now - Date.parse(active.start_at)) / 1000 : 0;
  return (
    <div className="bg-slate-900 rounded-2xl p-6 sm:p-8 text-white relative overflow-hidden flex flex-col justify-between min-h-[300px]">
      <div className="absolute inset-x-0 top-0 h-1.5" style={{ background: category?.color || "#334155" }} />
      <div className="flex items-center justify-between gap-3">
        <div className="caption !text-slate-400">{active ? "Идёт замер" : "Таймер остановлен"}</div>
        {active && <span className="flex items-center gap-2 text-xs text-red-300"><span className="h-2.5 w-2.5 rounded-full bg-red-500 pulse-dot" />ЗАПИСЬ</span>}
      </div>
      <div className="py-6">
        <div className="mono font-bold tracking-tight text-6xl sm:text-7xl xl:text-8xl leading-none" data-testid="timer-display">{fmtHMS(elapsed)}</div>
      </div>
      {active ? (
        <div className="space-y-1" data-testid="active-measurement-info">
          <div className="flex items-center gap-2 text-base font-semibold">
            <CategoryIcon icon={category?.icon} style={{ color: category?.color }} />
            {category?.name || "—"}
          </div>
          <div className="text-sm text-slate-400">
            {active.operation || "Операция не указана"} · начало в <span className="mono text-slate-200">{fmtTime(active.start_at)}</span>
          </div>
        </div>
      ) : (
        <div className="text-sm text-slate-400">Выберите тип процесса и нажмите «Начать замер». Время фиксируется по меткам и сохраняется при обновлении страницы.</div>
      )}
    </div>
  );
};

export default function TimerPanel({ study, active, categories, offset, busy, measurements, actions }) {
  const [catId, setCatId] = useState("");
  const [operation, setOperation] = useState("");
  const [unit, setUnit] = useState(study.unit);
  const [comment, setComment] = useState("");
  const closed = study.status === "completed";
  const activeCat = categories.find((c) => c.id === active?.category_id);
  const opsList = useMemo(() => [...new Set(measurements.map((m) => m.operation).filter(Boolean))], [measurements]);

  useEffect(() => {
    if (!catId && categories.length) setCatId(categories[0].id);
  }, [categories, catId]);

  const body = () => ({ category_id: catId, operation, unit: unit || study.unit, comment });
  const after = (r) => { if (r) setComment(""); };
  const selected = categories.find((c) => c.id === catId);

  return (
    <div className="grid xl:grid-cols-[1.1fr_1fr] gap-6">
      <div className="space-y-4">
        <TimerDisplay active={active} category={activeCat} offset={offset} />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Button size="lg" className="h-14 text-base bg-emerald-600 hover:bg-emerald-700" disabled={busy || !!active || closed || !catId}
            onClick={async () => after(await actions.start(body()))} data-testid="timer-start-button">
            <Play className="h-5 w-5 mr-2" />Начать замер
          </Button>
          <Button size="lg" className="h-14 text-base bg-red-600 hover:bg-red-700" disabled={busy || !active}
            onClick={actions.stop} data-testid="timer-stop-button">
            <Square className="h-5 w-5 mr-2" />Завершить замер
          </Button>
          <Button size="lg" variant="outline" className="h-14 text-base border-blue-200 text-blue-700 hover:bg-blue-50" disabled={busy || !active || closed || !catId}
            onClick={async () => after(await actions.switch(body()))} data-testid="timer-switch-button">
            <ArrowRightLeft className="h-5 w-5 mr-2" />Сменить процесс
          </Button>
        </div>
        {closed && <p className="text-sm text-slate-500" data-testid="study-closed-hint">Исследование завершено. Нажмите «Продолжить исследование», чтобы добавить замеры.</p>}
      </div>
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-4" data-testid="next-process-form">
        <div>
          <div className="caption">{active ? "Следующий процесс" : "Параметры замера"}</div>
          <p className="text-xs text-slate-500 mt-1">
            {active ? "«Сменить процесс» завершит текущий замер и сразу начнёт новый с этими параметрами." : "Выберите тип процесса перед началом замера."}
          </p>
        </div>
        <CategoryPicker categories={categories} value={catId} onChange={setCatId} />
        {selected && <div className="text-xs text-slate-500">Учитывается как: <b className="text-slate-700">{KINDS[selected.kind].label}</b></div>}
        <div className="grid sm:grid-cols-[1fr_120px] gap-3">
          <div className="space-y-1.5">
            <Label>Наименование операции</Label>
            <Input value={operation} onChange={(e) => setOperation(e.target.value)} list="ops-list" maxLength={200}
              placeholder="Например: упаковка коробок" data-testid="operation-input" />
            <datalist id="ops-list">{opsList.map((o) => <option key={o} value={o} />)}</datalist>
          </div>
          <div className="space-y-1.5">
            <Label>Ед. изм.</Label>
            <Input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={40} data-testid="unit-input" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Комментарий</Label>
          <Input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} placeholder="Необязательно" data-testid="comment-input" />
        </div>
      </div>
    </div>
  );
}

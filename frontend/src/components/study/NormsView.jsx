import { useEffect, useState } from "react";
import { Calculator, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import Warnings from "@/components/study/Warnings";
import WorkTimeFields, { workTimeFromStudy, validateWorkTime, workTimePayload } from "@/components/WorkTimeFields";
import { KINDS, fmtHM, fmtHMS, fmtNum, fmtPct } from "@/lib/format";

const Kpi = ({ label, value, sub, testid }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-5">
    <div className="caption">{label}</div>
    <div className="mono text-2xl sm:text-3xl font-bold text-slate-900 mt-2" data-testid={testid}>{value}</div>
    {sub && <div className="text-xs text-slate-500 mt-1">{sub}</div>}
  </div>
);

const Line = ({ k, v, strong }) => (
  <div className={`flex justify-between gap-4 py-1.5 text-sm ${strong ? "font-semibold text-slate-900" : "text-slate-600"}`}>
    <span>{k}</span><span className="mono text-right">{v}</span>
  </div>
);

const Variant1 = ({ r, onEdit }) => (
  <div className="bg-white border-2 border-blue-200 rounded-xl p-5 sm:p-6 space-y-4" data-testid="norm-variant-1-card">
    <div className="flex items-center gap-2 text-blue-700"><Calculator className="h-5 w-5" /><span className="caption !text-blue-700">Вариант 1</span></div>
    <h3 className="text-lg font-bold text-slate-900">По чистому времени основной работы</h3>
    <p className="text-sm text-slate-600">Производительность основной работы умножается на чистое рабочее время, заданное нормировщиком. Полная продолжительность смены для умножения не используется.</p>
    <div className="rounded-lg bg-slate-50 p-4 divide-y divide-slate-200">
      <Line k="Продолжительность смены" v={fmtHM(r.worktime.shift_sec)} />
      <Line k="− Прочее время смены" v={fmtHM(r.worktime.other_sec)} />
      <Line k="= Чистое рабочее время (база расчёта)" v={fmtHM(r.variant1.main_sec)} strong />
      <Line k="× Производительность, в час" v={`${fmtNum(r.main.productivity)} ${r.unit}`} />
    </div>
    <div className="flex items-end justify-between gap-3">
      <div>
        <div className="caption">Норма выработки за смену</div>
        <div className="mono text-4xl font-bold text-blue-700" data-testid="norm-v1-value">{fmtNum(r.variant1.norm, 1)} <span className="text-lg text-slate-500">{r.unit}</span></div>
      </div>
      <Button variant="outline" size="sm" onClick={onEdit} data-testid="edit-worktime-button">Изменить чистое время</Button>
    </div>
  </div>
);

const Variant2 = ({ r }) => (
  <div className="bg-white border-2 border-emerald-200 rounded-xl p-5 sm:p-6 space-y-4" data-testid="norm-variant-2-card">
    <div className="flex items-center gap-2 text-emerald-700"><Layers className="h-5 w-5" /><span className="caption !text-emerald-700">Вариант 2</span></div>
    <h3 className="text-lg font-bold text-slate-900">По фактической структуре смены</h3>
    <p className="text-sm text-slate-600">Доля каждого типа процесса в общем времени замеров переносится на чистое рабочее время. Выработка = производительность × прогнозируемое время основной работы.</p>
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid="v2-structure-table">
        <thead><tr className="text-left"><th className="caption py-1.5">Тип</th><th className="caption py-1.5 text-right">В замерах</th><th className="caption py-1.5 text-right">Доля</th><th className="caption py-1.5 text-right">В чистом времени</th></tr></thead>
        <tbody>
          {r.variant2.structure.filter((s) => s.observed_sec > 0 || s.kind !== "other").map((s) => (
            <tr key={s.kind} className="border-t border-slate-100">
              <td className="py-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full mr-2" style={{ background: KINDS[s.kind].color }} />{KINDS[s.kind].short}</td>
              <td className="py-1.5 mono text-right">{fmtHMS(s.observed_sec)}</td>
              <td className="py-1.5 mono text-right">{fmtPct(s.share)}</td>
              <td className="py-1.5 mono text-right">{fmtHM(s.net_sec)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <div className="rounded-lg bg-slate-50 p-4 divide-y divide-slate-200">
      <Line k="Чистое время × доля основной работы" v={`${fmtHM(r.worktime.net_sec)} × ${fmtPct(r.variant2.main_share)}`} />
      <Line k="= Время основной работы в смене" v={fmtHM(r.variant2.main_sec)} strong />
      <Line k="× Производительность, в час" v={`${fmtNum(r.main.productivity)} ${r.unit}`} />
    </div>
    <div>
      <div className="caption">Норма выработки за смену</div>
      <div className="mono text-4xl font-bold text-emerald-700" data-testid="norm-v2-value">{fmtNum(r.variant2.norm, 1)} <span className="text-lg text-slate-500">{r.unit}</span></div>
    </div>
  </div>
);

const Comparison = ({ r }) => {
  const a = r.variant1.norm, b = r.variant2.norm;
  if (a == null || b == null) return null;
  const diff = a - b;
  return (
    <div className="bg-slate-900 text-white rounded-xl p-5 sm:p-6" data-testid="norm-comparison">
      <div className="caption !text-slate-400">Разница между вариантами</div>
      <div className="mono text-3xl font-bold mt-2">{diff >= 0 ? "+" : ""}{fmtNum(diff, 1)} {r.unit} <span className="text-base text-slate-400">({a > 0 ? fmtNum((diff / a) * 100, 1) : "—"}%)</span></div>
      <p className="text-sm text-slate-300 mt-2 max-w-3xl">
        Вариант 1 считает, что всё чистое рабочее время ({fmtHM(r.variant1.main_sec)}) занято основной работой.
        Вариант 2 сохраняет наблюдаемую структуру внутри чистого времени (основная работа — {fmtHM(r.variant2.main_sec)}).
        {diff > 0 ? " В замерах зафиксированы вспомогательные процессы, отдых или ПЗ-время — их сокращение является резервом роста выработки." : ""}
      </p>
    </div>
  );
};

const OperationsTable = ({ r }) => (
  <div className="bg-white border border-slate-200 rounded-xl shadow-sm" data-testid="operations-table">
    <div className="p-5 border-b border-slate-100">
      <h2 className="text-lg font-bold text-slate-900">Расчёт по операциям основной работы</h2>
      <p className="text-xs text-slate-500">Производительность = объём / время основной работы в часах. Учтены только замеры с указанным объёмом.</p>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="bg-slate-50 text-left">
          {["Операция", "Замеры №", "Время", "Объём", "Произв./ч", "Время на ед.", "Норма В1", "Норма В2"].map((h) => <th key={h} className="px-3 py-2.5 caption whitespace-nowrap">{h}</th>)}
        </tr></thead>
        <tbody>
          {r.operations.map((o, i) => (
            <tr key={i} className="border-b border-slate-100" data-testid={`operation-row-${i}`}>
              <td className="px-3 py-2.5 font-medium text-slate-900">{o.operation}</td>
              <td className="px-3 py-2.5 mono text-slate-500">{o.numbers.join(", ")}</td>
              <td className="px-3 py-2.5 mono">{fmtHMS(o.seconds)}</td>
              <td className="px-3 py-2.5 mono">{fmtNum(o.volume, 3)} {o.unit}</td>
              <td className="px-3 py-2.5 mono font-semibold">{fmtNum(o.productivity)}</td>
              <td className="px-3 py-2.5 mono">{o.sec_per_unit != null ? `${fmtNum(o.sec_per_unit, 1)} с` : "—"}</td>
              <td className="px-3 py-2.5 mono text-blue-700">{fmtNum(o.norm_v1, 1)}</td>
              <td className="px-3 py-2.5 mono text-emerald-700">{fmtNum(o.norm_v2, 1)}</td>
            </tr>
          ))}
          {!r.operations.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-500">Нет завершённых замеров основной работы с указанным объёмом.</td></tr>}
        </tbody>
      </table>
    </div>
  </div>
);

const PlannedForm = ({ study, actions, busy, onDone }) => {
  const [f, setF] = useState(() => workTimeFromStudy(study));
  const [errors, setErrors] = useState({});
  useEffect(() => { setF(workTimeFromStudy(study)); }, [study]);
  const save = async () => {
    const errs = validateWorkTime(f);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    if (await actions.saveStudy({ ...study, ...workTimePayload(f) }, "Рабочее время сохранено, нормы пересчитаны")) onDone();
  };
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4" data-testid="worktime-form">
      <WorkTimeFields value={f} errors={errors} onChange={(k, v) => { setF((p) => ({ ...p, [k]: v })); setErrors({}); }} />
      <Button onClick={save} disabled={busy} className="bg-slate-900 hover:bg-slate-800" data-testid="worktime-save-button">Сохранить и пересчитать</Button>
    </div>
  );
};

export default function NormsView({ study, report: r, actions, busy }) {
  const [showPlanned, setShowPlanned] = useState(false);
  return (
    <div className="space-y-6" data-testid="norms-view">
      <Warnings report={r} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi label="Основная работа в замерах" value={fmtHMS(r.main.seconds)} sub={`замеры № ${r.main.numbers.join(", ") || "—"}`} testid="kpi-main-time" />
        <Kpi label="Выполненный объём" value={`${fmtNum(r.main.volume, 3)}`} sub={r.unit} testid="kpi-main-volume" />
        <Kpi label="Производительность в час" value={fmtNum(r.main.productivity)} sub={`${r.unit} / ч`} testid="kpi-productivity" />
        <Kpi label="Время на единицу" value={r.main.sec_per_unit != null ? `${fmtNum(r.main.sec_per_unit, 1)} с` : "—"}
          sub={r.main.cv_percent != null ? `коэф. вариации ${fmtNum(r.main.cv_percent, 1)}%` : "мало данных для оценки разброса"} testid="kpi-sec-per-unit" />
      </div>
      <div className="grid lg:grid-cols-2 gap-6">
        <Variant1 r={r} onEdit={() => setShowPlanned((v) => !v)} />
        <Variant2 r={r} />
      </div>
      {showPlanned && <PlannedForm study={study} actions={actions} busy={busy} onDone={() => setShowPlanned(false)} />}
      <Comparison r={r} />
      <OperationsTable r={r} />
      <p className="text-xs text-slate-500" data-testid="calc-basis">
        Основание расчёта: {r.finished_count} завершённых замеров общей длительностью {fmtHMS(r.total_sec)};
        основная работа в единице «{r.unit}» — {r.main.count} замеров, {fmtHMS(r.main.seconds)}. Время отдыха, вспомогательной работы, ПЗ и прочих процессов в производительность не включается.
      </p>
    </div>
  );
}

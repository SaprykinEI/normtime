import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend } from "recharts";
import Warnings from "@/components/study/Warnings";
import { KINDS, fmtHM, fmtHMS, fmtNum, fmtPct } from "@/lib/format";

const Card = ({ title, children, testid, className = "" }) => (
  <div className={`bg-white border border-slate-200 rounded-xl shadow-sm p-5 ${className}`} data-testid={testid}>
    <h3 className="text-base font-bold text-slate-900 mb-4">{title}</h3>
    {children}
  </div>
);

const Kpi = ({ label, value, color, testid }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-4">
    <div className="flex items-center gap-2">
      {color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />}
      <div className="caption">{label}</div>
    </div>
    <div className="mono text-2xl font-bold text-slate-900 mt-2" data-testid={testid}>{value}</div>
  </div>
);

const WorkTimeCard = ({ wt }) => {
  const netPct = wt.net_share * 100;
  return (
    <Card title="Структура рабочего времени" testid="worktime-card">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div><div className="caption">Продолжительность смены</div><div className="mono text-xl font-bold mt-1" data-testid="wt-shift">{fmtHM(wt.shift_sec)}</div></div>
        <div><div className="caption">Чистое рабочее время</div><div className="mono text-xl font-bold mt-1 text-blue-700" data-testid="wt-net">{fmtHM(wt.net_sec)}</div></div>
        <div><div className="caption">Прочее время</div><div className="mono text-xl font-bold mt-1 text-slate-500" data-testid="wt-other">{fmtHM(wt.other_sec)}</div></div>
        <div><div className="caption">Доля чистого времени</div><div className="mono text-xl font-bold mt-1" data-testid="wt-net-share">{fmtPct(wt.net_share)}</div></div>
      </div>
      <div className="mt-5 h-9 w-full rounded-lg overflow-hidden flex text-xs font-semibold text-white" data-testid="wt-bar">
        <div className="bg-blue-600 flex items-center px-3 whitespace-nowrap" style={{ width: `${netPct}%` }}>Чистое {fmtPct(wt.net_share)}</div>
        {wt.other_sec > 0 && <div className="bg-slate-400 flex items-center px-3 whitespace-nowrap overflow-hidden" style={{ width: `${100 - netPct}%` }}>Прочее</div>}
      </div>
      <p className="text-sm text-slate-600 mt-4" data-testid="wt-comment">
        <span className="font-semibold text-slate-800">Прочее время включает: </span>{wt.comment || "—"}
      </p>
    </Card>
  );
};

const Empty = () => <div className="h-64 flex items-center justify-center text-sm text-slate-400">Недостаточно данных</div>;

export default function AnalyticsView({ report: r }) {
  const share = (k) => (r.total_sec > 0 ? r.by_kind[k] / r.total_sec : null);
  const pie = r.by_category.filter((c) => c.seconds > 0).map((c) => ({ name: c.name, value: c.seconds, color: c.color }));
  const bars = r.operations.filter((o) => o.productivity != null).map((o) => ({ name: o.operation, value: o.productivity, unit: o.unit }));
  const compare = [
    { name: "Факт за время замеров", value: r.main.volume || 0, color: "#0F172A" },
    { name: "Норма — вариант 1", value: r.variant1.norm || 0, color: "#2563EB" },
    { name: "Норма — вариант 2", value: r.variant2.norm || 0, color: "#10B981" },
  ];
  const coverage = r.shift_sec > 0 ? r.total_sec / r.shift_sec : null;

  return (
    <div className="space-y-6" data-testid="analytics-view">
      <Warnings report={r} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi label="Общая длительность замеров" value={fmtHMS(r.total_sec)} testid="an-total" />
        <Kpi label="Охват смены" value={fmtPct(coverage)} testid="an-coverage" />
        <Kpi label={`Ср. производительность, ${r.unit}/ч`} value={fmtNum(r.main.productivity)} testid="an-productivity" />
        <Kpi label="Прогноз за смену (В1 / В2)" value={`${fmtNum(r.variant1.norm, 0)} / ${fmtNum(r.variant2.norm, 0)}`} testid="an-forecast" />
        {["main", "auxiliary", "rest", "pz"].map((k) => (
          <Kpi key={k} label={`Доля: ${KINDS[k].short}`} value={fmtPct(share(k))} color={KINDS[k].color} testid={`an-share-${k}`} />
        ))}
      </div>
      <WorkTimeCard wt={r.worktime} />
      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="Распределение рабочего времени" testid="analytics-pie-chart">
          {pie.length ? (
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie data={pie} dataKey="value" nameKey="name" innerRadius={60} outerRadius={105} paddingAngle={2}>
                  {pie.map((p, i) => <Cell key={i} fill={p.color} />)}
                </Pie>
                <Tooltip formatter={(v) => [`${fmtHMS(v)} (${fmtPct(v / r.total_sec)})`, "Время"]} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          ) : <Empty />}
        </Card>
        <Card title="Производительность по операциям, в час" testid="analytics-bar-chart">
          {bars.length ? (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={bars} margin={{ left: -10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v, n, p) => [`${fmtNum(v)} ${p.payload.unit}/ч`, "Производительность"]} />
                <Bar dataKey="value" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={60} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Empty />}
        </Card>
      </div>
      <Card title={`Факт и прогнозируемая норма, ${r.unit}`} testid="analytics-compare-chart">
        {r.main.productivity != null ? (
          <div className="grid lg:grid-cols-[1fr_280px] gap-6 items-center">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={compare} layout="vertical" margin={{ left: 40 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={150} />
                <Tooltip formatter={(v) => [`${fmtNum(v, 1)} ${r.unit}`, "Объём"]} />
                <Bar dataKey="value" radius={[0, 6, 6, 0]} maxBarSize={36}>
                  {compare.map((c, i) => <Cell key={i} fill={c.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div className="space-y-3 text-sm text-slate-600">
              <p>За {fmtHMS(r.total_sec)} замеров выполнено <b className="text-slate-900">{fmtNum(r.main.volume, 1)} {r.unit}</b>.</p>
              <p>Это <b className="text-slate-900" data-testid="an-fact-share">{r.variant2.norm ? fmtPct(r.main.volume / r.variant2.norm) : "—"}</b> от прогнозируемой нормы по фактической структуре смены.</p>
            </div>
          </div>
        ) : <Empty />}
      </Card>
    </div>
  );
}

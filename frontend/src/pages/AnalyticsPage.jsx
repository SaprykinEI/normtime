import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import AnalyticsView from "@/components/study/AnalyticsView";
import { useApi, errMsg } from "@/lib/api";
import { fmtDate, fmtHM } from "@/lib/format";

export default function AnalyticsPage() {
  const api = useApi();
  const [params, setParams] = useSearchParams();
  const [studies, setStudies] = useState(null);
  const [data, setData] = useState(null);
  const sid = params.get("study") || studies?.[0]?.id;

  useEffect(() => {
    api.get("/studies").then((r) => setStudies(r.data)).catch((e) => toast.error(errMsg(e)));
  }, [api]);

  useEffect(() => {
    if (!sid) {
      return;
    }
    setData(null);
    api.get(`/studies/${sid}`).then((r) => setData(r.data)).catch((e) => toast.error(errMsg(e)));
  }, [api, sid]);

  return (
    <div className="space-y-6 fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="caption">Аналитика</div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 mt-1">Анализ рабочего времени</h1>
        </div>
        {studies?.length > 0 && (
          <Select value={sid} onValueChange={(v) => setParams({ study: v })}>
            <SelectTrigger className="w-full sm:w-96 bg-white" data-testid="analytics-study-select"><SelectValue /></SelectTrigger>
            <SelectContent className="bg-white">
              {studies.map((s) => <SelectItem key={s.id} value={s.id}>{s.employee_name} — {s.title} ({fmtDate(s.date)})</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>
      {studies?.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500" data-testid="analytics-empty">
          Исследований пока нет. <Link to="/" className="text-blue-600 underline">Создайте первое исследование</Link>.
        </div>
      )}
      {data && (
        <>
          <div className="text-sm text-slate-500">
            {data.study.position || "—"} · {data.study.department || "—"} · смена {fmtHM(data.study.shift_minutes * 60)} / чистое {fmtHM(data.study.net_minutes * 60)} ·{" "}
            <Link to={`/studies/${data.study.id}?tab=norms`} className="text-blue-600 hover:underline" data-testid="analytics-open-study">открыть исследование</Link>
          </div>
          <AnalyticsView report={data.report} />
        </>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { toast } from "sonner";
import { PlayCircle, ArrowRight } from "lucide-react";
import StudyForm from "@/components/StudyForm";
import { useApi, errMsg } from "@/lib/api";
import { fmtDate, fmtHMS } from "@/lib/format";

const OpenStudies = ({ items }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3" data-testid="open-studies">
    <div className="caption">Незавершённые исследования</div>
    {items.length === 0 && <p className="text-sm text-slate-500">Нет исследований в работе.</p>}
    {items.map((s) => (
      <Link key={s.id} to={`/studies/${s.id}`} data-testid={`open-study-${s.id}`}
        className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 hover:border-blue-300 hover:bg-blue-50/40 transition-colors">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-900 truncate">{s.employee_name}</div>
          <div className="text-xs text-slate-500 truncate">{s.title} · {fmtDate(s.date)}</div>
          <div className="text-xs text-slate-500 mono mt-1">{s.measurement_count} замеров · {fmtHMS(s.total_sec)}</div>
        </div>
        {s.has_active ? <span className="h-2.5 w-2.5 rounded-full bg-red-500 pulse-dot flex-shrink-0" title="Идёт замер" /> : <ArrowRight className="h-4 w-4 text-slate-400 flex-shrink-0" />}
      </Link>
    ))}
  </div>
);

export default function NewStudyPage() {
  const api = useApi();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState([]);

  useEffect(() => {
    api.get("/studies", { params: { status: "in_progress" } }).then((r) => setOpen(r.data.slice(0, 5))).catch(() => {});
  }, [api]);

  const submit = async (data) => {
    setBusy(true);
    try {
      const { data: s } = await api.post("/studies", data);
      toast.success("Исследование создано");
      navigate(`/studies/${s.id}`);
    } catch (e) {
      toast.error(errMsg(e));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 fade-up">
      <div>
        <div className="caption">Главный экран</div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 mt-1">Новое исследование</h1>
        <p className="text-slate-500 mt-2 max-w-2xl">Заполните данные о сотруднике и смене. После запуска откроется экран хронометража.</p>
      </div>
      <div className="grid xl:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 sm:p-7">
          <StudyForm onSubmit={submit} busy={busy} submitLabel={<><PlayCircle className="h-5 w-5 mr-2" />Начать исследование</>} />
        </div>
        <OpenStudies items={open} />
      </div>
    </div>
  );
}

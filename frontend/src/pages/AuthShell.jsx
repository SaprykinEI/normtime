import { Timer, CheckCircle2 } from "lucide-react";

const POINTS = [
  "Точный хронометраж по временным меткам",
  "Учёт основной, вспомогательной работы, отдыха и ПЗ-времени",
  "Два варианта расчёта нормы выработки за смену",
];

export default function AuthShell({ children }) {
  return (
    <div className="min-h-screen flex bg-slate-50">
      <div className="hidden lg:flex w-[44%] bg-slate-900 text-white flex-col justify-between p-12">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-blue-600 flex items-center justify-center"><Timer className="h-5 w-5" /></div>
          <span className="font-heading font-bold text-xl">НормаСмена</span>
        </div>
        <div className="space-y-8">
          <h1 className="text-4xl xl:text-5xl font-extrabold leading-tight">Хронометраж рабочего дня и обоснованные нормы выработки</h1>
          <ul className="space-y-3">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-3 text-slate-300"><CheckCircle2 className="h-5 w-5 text-emerald-400 mt-0.5" />{p}</li>
            ))}
          </ul>
        </div>
        <div className="mono text-6xl font-bold text-slate-700">08:00:00</div>
      </div>
      <div className="flex-1 flex flex-col items-center justify-center p-4 gap-6" data-testid="auth-page">
        <div className="lg:hidden flex items-center gap-2">
          <Timer className="h-6 w-6 text-blue-600" /><span className="font-heading font-bold text-xl">НормаСмена</span>
        </div>
        {children}
      </div>
    </div>
  );
}

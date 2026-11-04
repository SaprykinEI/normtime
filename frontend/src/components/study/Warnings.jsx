import { AlertTriangle, Info, ShieldCheck } from "lucide-react";

export default function Warnings({ report }) {
  if (!report.warnings.length) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800" data-testid="reliable-banner">
        <ShieldCheck className="h-5 w-5 flex-shrink-0" />Данных достаточно для прогноза по заданным критериям достоверности.
      </div>
    );
  }
  return (
    <div className="space-y-2" data-testid="scarcity-warning-banner">
      {report.warnings.map((w) => (
        <div key={w.code} data-testid={`warning-${w.code}`}
          className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${w.level === "warning" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-blue-200 bg-blue-50 text-blue-900"}`}>
          {w.level === "warning" ? <AlertTriangle className="h-5 w-5 flex-shrink-0" /> : <Info className="h-5 w-5 flex-shrink-0" />}
          {w.text}
        </div>
      ))}
    </div>
  );
}

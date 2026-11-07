import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, Pencil, Flag, RotateCcw, FileText, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import StudyForm from "@/components/StudyForm";
import { fmtDate, fmtHM, fmtHMS, useNow, STATUS } from "@/lib/format";

const Stat = ({ label, value, testid, mono }) => (
  <div className="min-w-0">
    <div className="caption">{label}</div>
    <div className={`mt-1 text-sm sm:text-base font-semibold text-slate-900 truncate ${mono ? "mono" : ""}`} data-testid={testid}>{value}</div>
  </div>
);

const StatusPill = ({ study, active }) => {
  if (active) return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200">
      <span className="h-2 w-2 rounded-full bg-red-500 pulse-dot" />Идёт замер
    </span>
  );
  const s = STATUS[study.status];
  return <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${s.cls}`}>{s.label}</span>;
};

export default function StudyHeader({ study, report, active, offset, busy, actions }) {
  const now = useNow(offset, !!active);
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [exporting, setExporting] = useState("");
  const doExport = async (fmt) => {
    setExporting(fmt);
    await actions.exportFile(fmt);
    setExporting("");
  };
  const live = active ? (now - Date.parse(active.start_at)) / 1000 : 0;
  const count = report.finished_count + (active ? 1 : 0);

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-5" data-testid="study-header">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to="/studies" className="inline-flex items-center text-xs text-slate-500 hover:text-slate-900" data-testid="back-to-studies">
            <ChevronLeft className="h-3.5 w-3.5" />Исследования
          </Link>
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900" data-testid="study-title">{study.title}</h1>
            <span data-testid="study-status"><StatusPill study={study} active={active} /></span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => doExport("pdf")} disabled={!!exporting} data-testid="export-pdf-button">
            <FileText className="h-4 w-4 mr-1.5 text-red-600" />{exporting === "pdf" ? "Формирование…" : "PDF"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => doExport("xlsx")} disabled={!!exporting} data-testid="export-xlsx-button">
            <FileSpreadsheet className="h-4 w-4 mr-1.5 text-emerald-600" />{exporting === "xlsx" ? "Формирование…" : "Excel"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setEdit(true)} data-testid="edit-study-button"><Pencil className="h-4 w-4 mr-1.5" />Изменить</Button>
          {study.status === "completed" ? (
            <Button size="sm" onClick={actions.reopen} disabled={busy} className="bg-blue-600 hover:bg-blue-700" data-testid="reopen-study-button"><RotateCcw className="h-4 w-4 mr-1.5" />Продолжить исследование</Button>
          ) : (
            <Button size="sm" onClick={() => setConfirm(true)} disabled={busy} className="bg-slate-900 hover:bg-slate-800" data-testid="complete-study-button"><Flag className="h-4 w-4 mr-1.5" />Завершить исследование</Button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 border-t border-slate-100 pt-4">
        <Stat label="Сотрудник" value={study.employee_name} testid="header-employee" />
        <Stat label="Должность / подразделение" value={[study.position, study.department].filter(Boolean).join(" · ") || "—"} testid="header-position" />
        <Stat label="Дата" value={fmtDate(study.date)} testid="header-date" />
        <Stat label="Смена / чистое время" value={`${fmtHM(study.shift_minutes * 60)} / ${fmtHM(study.net_minutes * 60)}`} testid="header-shift" />
        <Stat label="Время замеров" value={fmtHMS(report.total_sec + live)} testid="header-total-time" mono />
        <Stat label="Замеров" value={count} testid="header-count" mono />
        {(study.equipment_name || study.trailer_name || study.field_number) && (
          <>
            <Stat label="Техника" value={study.equipment_name || "—"} testid="header-equipment" />
            <Stat label="Прицепное устройство" value={study.trailer_name || "—"} testid="header-trailer" />
            <Stat label="Участок / поле" value={study.field_number || "—"} testid="header-field-number" />
          </>
        )}
      </div>
      <Dialog open={edit} onOpenChange={setEdit}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-white">
          <DialogHeader><DialogTitle>Данные исследования</DialogTitle></DialogHeader>
          <StudyForm study={study} busy={busy} submitLabel="Сохранить"
            onSubmit={async (body) => { if (await actions.saveStudy(body)) setEdit(false); }} />
        </DialogContent>
      </Dialog>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent className="bg-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Завершить исследование?</AlertDialogTitle>
            <AlertDialogDescription>
              {active ? "Идущий замер будет автоматически остановлен текущим временем. " : ""}
              Все данные сохранятся. Исследование можно будет продолжить позже.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="complete-cancel">Отмена</AlertDialogCancel>
            <AlertDialogAction onClick={actions.complete} data-testid="complete-confirm">Завершить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

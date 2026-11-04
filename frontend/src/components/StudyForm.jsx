import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { todayStr } from "@/lib/format";

const UNITS = ["шт.", "кг", "м", "м²", "упак.", "л", "т", "комплект", "операция"];

const Field = ({ label, error, children, className = "" }) => (
  <div className={`space-y-1.5 ${className}`}>
    <Label className="text-slate-700">{label}</Label>
    {children}
    {error && <p className="text-xs text-red-600" data-testid="form-error">{error}</p>}
  </div>
);

export function initialForm(s) {
  return {
    title: s?.title || "", employee_name: s?.employee_name || "", position: s?.position || "",
    department: s?.department || "", date: s?.date || todayStr(),
    hours: s ? String(Math.floor(s.shift_minutes / 60)) : "8", minutes: s ? String(s.shift_minutes % 60) : "0",
    unit: s?.unit || "шт.", note: s?.note || "",
    min_measurements: String(s?.min_measurements ?? 5), min_main_minutes: String(s?.min_main_minutes ?? 30),
  };
}

function validate(f) {
  const e = {};
  if (!f.title.trim()) e.title = "Укажите название исследования";
  if (!f.employee_name.trim()) e.employee_name = "Укажите ФИО сотрудника";
  if (!f.date) e.date = "Укажите дату";
  const h = Number(f.hours), m = Number(f.minutes);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 24 || m < 0 || m > 59 || h * 60 + m < 1 || h * 60 + m > 1440)
    e.shift = "Смена: от 1 минуты до 24 часов (минуты 0–59)";
  if (!f.unit.trim()) e.unit = "Укажите единицу измерения";
  if (!(Number(f.min_measurements) >= 1)) e.min_measurements = "Не менее 1";
  if (!(Number(f.min_main_minutes) >= 1)) e.min_main_minutes = "Не менее 1 мин";
  return e;
}

export default function StudyForm({ study, onSubmit, submitLabel, busy }) {
  const [f, setF] = useState(() => initialForm(study));
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => {
    setF((p) => ({ ...p, [k]: e.target.value }));
    setErrors((p) => ({ ...p, [k]: undefined, ...(k === "hours" || k === "minutes" ? { shift: undefined } : {}) }));
  };

  const submit = (e) => {
    e.preventDefault();
    const errs = validate(f);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    onSubmit({
      title: f.title, employee_name: f.employee_name, position: f.position, department: f.department,
      date: f.date, shift_minutes: Number(f.hours) * 60 + Number(f.minutes), unit: f.unit, note: f.note,
      min_measurements: Number(f.min_measurements), min_main_minutes: Number(f.min_main_minutes),
      planned_pz_min: study?.planned_pz_min ?? 0, planned_rest_min: study?.planned_rest_min ?? 0,
      planned_aux_min: study?.planned_aux_min ?? 0,
    });
  };

  return (
    <form onSubmit={submit} className="space-y-6" data-testid="study-form" noValidate>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Название исследования *" error={errors.title} className="sm:col-span-2">
          <Input value={f.title} onChange={set("title")} placeholder="Например: Хронометраж упаковщика, участок №2" data-testid="study-title-input" />
        </Field>
        <Field label="ФИО сотрудника *" error={errors.employee_name}>
          <Input value={f.employee_name} onChange={set("employee_name")} placeholder="Иванов Иван Иванович" data-testid="study-employee-input" />
        </Field>
        <Field label="Должность">
          <Input value={f.position} onChange={set("position")} placeholder="Упаковщик" data-testid="study-position-input" />
        </Field>
        <Field label="Подразделение">
          <Input value={f.department} onChange={set("department")} placeholder="Цех упаковки" data-testid="study-department-input" />
        </Field>
        <Field label="Дата проведения замеров *" error={errors.date}>
          <Input type="date" value={f.date} onChange={set("date")} data-testid="study-date-input" />
        </Field>
        <Field label="Продолжительность смены *" error={errors.shift}>
          <div className="flex items-center gap-2">
            <Input type="number" min="0" max="24" value={f.hours} onChange={set("hours")} className="w-24" data-testid="study-shift-hours-input" />
            <span className="text-sm text-slate-500">ч</span>
            <Input type="number" min="0" max="59" value={f.minutes} onChange={set("minutes")} className="w-24" data-testid="study-shift-minutes-input" />
            <span className="text-sm text-slate-500">мин</span>
          </div>
        </Field>
        <Field label="Единица измерения выработки *" error={errors.unit}>
          <Input value={f.unit} onChange={set("unit")} list="unit-presets" data-testid="study-unit-input" />
          <datalist id="unit-presets">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {UNITS.slice(0, 6).map((u) => (
              <button type="button" key={u} onClick={() => setF((p) => ({ ...p, unit: u }))}
                className={`text-xs px-2 py-1 rounded-md border transition-colors ${f.unit === u ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 hover:border-slate-400"}`}
                data-testid={`unit-preset-${u}`}>{u}</button>
            ))}
          </div>
        </Field>
        <Field label="Примечание" className="sm:col-span-2">
          <Textarea value={f.note} onChange={set("note")} rows={3} placeholder="Условия проведения, оборудование, особенности смены" data-testid="study-note-input" />
        </Field>
      </div>
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div>
          <div className="text-sm font-semibold text-slate-800">Критерии достоверности прогноза</div>
          <p className="text-xs text-slate-500">При меньшем объёме данных приложение предупредит, что прогноз недостаточно достоверен.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Минимум замеров основной работы" error={errors.min_measurements}>
            <Input type="number" min="1" value={f.min_measurements} onChange={set("min_measurements")} data-testid="study-min-measurements-input" />
          </Field>
          <Field label="Минимум времени основной работы, мин" error={errors.min_main_minutes}>
            <Input type="number" min="1" value={f.min_main_minutes} onChange={set("min_main_minutes")} data-testid="study-min-minutes-input" />
          </Field>
        </div>
      </div>
      <Button type="submit" size="lg" disabled={busy} className="bg-slate-900 hover:bg-slate-800 w-full sm:w-auto" data-testid="study-form-submit">
        {submitLabel}
      </Button>
    </form>
  );
}

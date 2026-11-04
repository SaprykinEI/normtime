import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { todayStr } from "@/lib/format";
import WorkTimeFields, { workTimeFromStudy, validateWorkTime, workTimePayload } from "@/components/WorkTimeFields";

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
    ...workTimeFromStudy(s),
    unit: s?.unit || "шт.", note: s?.note || "",
    min_measurements: String(s?.min_measurements ?? 5), min_main_minutes: String(s?.min_main_minutes ?? 30),
  };
}

function validate(f) {
  const e = validateWorkTime(f);
  if (!f.title.trim()) e.title = "Укажите название исследования";
  if (!f.employee_name.trim()) e.employee_name = "Укажите ФИО сотрудника";
  if (!f.date) e.date = "Укажите дату";
  if (!f.unit.trim()) e.unit = "Укажите единицу измерения";
  if (!(Number(f.min_measurements) >= 1)) e.min_measurements = "Не менее 1";
  if (!(Number(f.min_main_minutes) >= 1)) e.min_main_minutes = "Не менее 1 мин";
  return e;
}

export default function StudyForm({ study, onSubmit, submitLabel, busy }) {
  const [f, setF] = useState(() => initialForm(study));
  const [errors, setErrors] = useState({});
  const ERR_KEY = { hours: "shift", minutes: "shift", netHours: "net", netMinutes: "net" };
  const update = (k, val) => {
    setF((p) => ({ ...p, [k]: val }));
    setErrors((p) => ({ ...p, [k]: undefined, ...(ERR_KEY[k] ? { [ERR_KEY[k]]: undefined } : {}),
      ...(k !== "otherComment" ? { net: undefined } : {}) }));
  };
  const set = (k) => (e) => update(k, e.target.value);

  const submit = (e) => {
    e.preventDefault();
    const errs = validate(f);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    onSubmit({
      title: f.title, employee_name: f.employee_name, position: f.position, department: f.department,
      date: f.date, ...workTimePayload(f), unit: f.unit, note: f.note,
      min_measurements: Number(f.min_measurements), min_main_minutes: Number(f.min_main_minutes),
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
        <Field label="Единица измерения выработки *" error={errors.unit} className="sm:col-span-2">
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
      <WorkTimeFields value={f} onChange={update} errors={errors} />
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

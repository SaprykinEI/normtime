import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fmtHM } from "@/lib/format";

export function workTimeFromStudy(s) {
  const shift = s?.shift_minutes ?? 480;
  const net = s?.net_minutes ?? shift;
  return {
    hours: String(Math.floor(shift / 60)), minutes: String(shift % 60),
    netHours: String(Math.floor(net / 60)), netMinutes: String(net % 60),
    otherComment: s?.other_time_comment || "",
  };
}

const toMin = (h, m) => {
  const H = Number(h), M = Number(m);
  if (!Number.isInteger(H) || !Number.isInteger(M) || H < 0 || H > 24 || M < 0 || M > 59) return null;
  return H * 60 + M;
};

export function workTimeMinutes(v) {
  const shift = toMin(v.hours, v.minutes);
  const net = toMin(v.netHours, v.netMinutes);
  return { shift, net, other: shift != null && net != null ? shift - net : null };
}

export function validateWorkTime(v) {
  const e = {};
  const { shift, net, other } = workTimeMinutes(v);
  if (shift == null || shift < 1 || shift > 1440) e.shift = "Смена: от 1 минуты до 24 часов (минуты 0–59)";
  if (net == null || net < 1) e.net = "Чистое рабочее время: не менее 1 минуты (минуты 0–59)";
  else if (shift != null && net > shift) e.net = "Чистое рабочее время не может превышать продолжительность смены";
  if (other > 0 && !v.otherComment.trim()) e.otherComment = "Укажите, что входит в прочее время";
  return e;
}

export function workTimePayload(v) {
  const { shift, net, other } = workTimeMinutes(v);
  return { shift_minutes: shift, net_minutes: net, other_time_comment: other > 0 ? v.otherComment.trim() : "" };
}

const HM = ({ h, m, onH, onM, testid }) => (
  <div className="flex items-center gap-2">
    <Input type="number" min="0" max="24" value={h} onChange={onH} className="w-20" data-testid={`${testid}-hours-input`} />
    <span className="text-sm text-slate-500">ч</span>
    <Input type="number" min="0" max="59" value={m} onChange={onM} className="w-20" data-testid={`${testid}-minutes-input`} />
    <span className="text-sm text-slate-500">мин</span>
  </div>
);

const Err = ({ text, id }) => (text ? <p className="text-xs text-red-600" data-testid={id}>{text}</p> : null);

export default function WorkTimeFields({ value: v, onChange, errors = {} }) {
  const set = (k) => (e) => onChange(k, e.target.value);
  const { other } = workTimeMinutes(v);
  const bad = other == null || other < 0;
  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 space-y-4" data-testid="worktime-block">
      <div>
        <div className="text-sm font-semibold text-slate-800">Рабочее время смены</div>
        <p className="text-xs text-slate-500">Норма выработки рассчитывается от чистого рабочего времени, а не от полной смены.</p>
      </div>
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <Label>Продолжительность смены *</Label>
          <HM h={v.hours} m={v.minutes} onH={set("hours")} onM={set("minutes")} testid="study-shift" />
          <Err text={errors.shift} id="shift-error" />
        </div>
        <div className="space-y-1.5">
          <Label>Чистое рабочее время *</Label>
          <HM h={v.netHours} m={v.netMinutes} onH={set("netHours")} onM={set("netMinutes")} testid="study-net" />
          <Err text={errors.net} id="net-error" />
        </div>
        <div className="space-y-1.5">
          <Label>Прочее время смены</Label>
          <div className={`h-10 flex items-center px-3 rounded-md border mono font-semibold ${bad ? "border-red-300 text-red-600 bg-red-50" : "border-slate-200 bg-white text-slate-900"}`}
            data-testid="study-other-time">
            {other == null ? "—" : bad ? "отрицательное" : fmtHM(other * 60)}
          </div>
          <p className="text-xs text-slate-500">= смена − чистое время</p>
        </div>
      </div>
      {other > 0 && (
        <div className="space-y-1.5">
          <Label>Комментарий: что входит в прочее время *</Label>
          <Textarea rows={2} value={v.otherComment} onChange={set("otherComment")} maxLength={1000}
            placeholder="Получение нарядов, переезд к месту работы, ожидание допуска к выполнению работ" data-testid="study-other-comment-input" />
          <Err text={errors.otherComment} id="other-comment-error" />
        </div>
      )}
    </div>
  );
}

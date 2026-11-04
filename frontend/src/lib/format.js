import { useEffect, useState } from "react";
import {
  Briefcase, Wrench, Coffee, ClipboardCheck, Package, Truck, Hammer, Cog, Phone, Users,
  Clock, PauseCircle, Box, Scissors, FlaskConical, MonitorCog,
} from "lucide-react";

export const KINDS = {
  main: { label: "Основная работа", short: "Основная", color: "#2563EB" },
  auxiliary: { label: "Вспомогательная работа", short: "Вспомогательная", color: "#10B981" },
  rest: { label: "Отдых", short: "Отдых", color: "#F59E0B" },
  pz: { label: "Подготовительно-заключительное время", short: "ПЗ-время", color: "#8B5CF6" },
  other: { label: "Прочее (не основная работа)", short: "Прочее", color: "#64748B" },
};

export const ICONS = {
  briefcase: Briefcase, wrench: Wrench, coffee: Coffee, "clipboard-check": ClipboardCheck,
  package: Package, truck: Truck, hammer: Hammer, cog: Cog, phone: Phone, users: Users,
  clock: Clock, pause: PauseCircle, box: Box, scissors: Scissors, flask: FlaskConical, monitor: MonitorCog,
};

export const CategoryIcon = ({ icon, className = "h-4 w-4", style }) => {
  const I = ICONS[icon] || Box;
  return <I className={className} style={style} />;
};

export const pad = (n) => String(n).padStart(2, "0");

export function fmtHMS(sec) {
  if (sec == null) return "—";
  const s = Math.max(0, Math.floor(sec));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function fmtHM(sec) {
  if (sec == null) return "—";
  const m = Math.round(sec / 60);
  return `${Math.floor(m / 60)} ч ${pad(m % 60)} мин`;
}

export function fmtNum(x, d = 2) {
  if (x == null || Number.isNaN(x)) return "—";
  return Number(x).toLocaleString("ru-RU", { maximumFractionDigits: d });
}

export const fmtPct = (x) => (x == null ? "—" : `${fmtNum(x * 100, 1)}%`);

export function fmtTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function fmtDate(d) {
  if (!d) return "—";
  const [y, m, day] = d.split("-");
  return `${day}.${m}.${y}`;
}

export function toLocalInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function useNow(offset = 0, enabled = true) {
  const [now, setNow] = useState(Date.now() + offset);
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    setNow(Date.now() + offset);
    const t = setInterval(() => setNow(Date.now() + offset), 250);
    return () => clearInterval(t);
  }, [offset, enabled]);
  return now;
}

export const STATUS = {
  in_progress: { label: "В работе", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  completed: { label: "Завершено", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

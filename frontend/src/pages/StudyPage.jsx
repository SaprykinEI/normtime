import { useCallback, useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useApi, errMsg } from "@/lib/api";
import StudyHeader from "@/components/study/StudyHeader";
import TimerPanel from "@/components/study/TimerPanel";
import MeasurementsTable from "@/components/study/MeasurementsTable";
import VolumeDialog from "@/components/study/VolumeDialog";
import NormsView from "@/components/study/NormsView";
import AnalyticsView from "@/components/study/AnalyticsView";

export default function StudyPage() {
  const { id } = useParams();
  const api = useApi();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") || "timer";
  const [data, setData] = useState(null);
  const [offset, setOffset] = useState(0);
  const [categories, setCategories] = useState([]);
  const [busy, setBusy] = useState(false);
  const [volumeFor, setVolumeFor] = useState(null);
  const [notFound, setNotFound] = useState(false);

  const apply = useCallback((d) => {
    setData(d);
    setOffset(Date.parse(d.server_now) - Date.now());
    return d;
  }, []);

  useEffect(() => {
    api.get(`/studies/${id}`).then((r) => apply(r.data)).catch((e) => {
      if (e?.response?.status === 404) setNotFound(true); else toast.error(errMsg(e));
    });
    api.get("/categories").then((r) => setCategories(r.data)).catch((e) => toast.error(errMsg(e)));
  }, [api, id, apply]);

  const run = useCallback(async (fn, okMsg) => {
    setBusy(true);
    try {
      const r = await fn();
      apply(r.data);
      if (okMsg) toast.success(okMsg);
      return r.data;
    } catch (e) {
      toast.error(errMsg(e));
      return null;
    } finally {
      setBusy(false);
    }
  }, [apply]);

  const askVolume = (d) => {
    if (d?.stopped_id) setVolumeFor(d.measurements.find((m) => m.id === d.stopped_id) || null);
  };

  const actions = {
    start: (body) => run(() => api.post(`/studies/${id}/measurements/start`, body), "Замер начат"),
    stop: async () => askVolume(await run(() => api.post(`/studies/${id}/measurements/stop`))),
    switch: async (body) => askVolume(await run(() => api.post(`/studies/${id}/measurements/switch`, body), "Процесс переключён")),
    update: (mid, body, msg = "Замер сохранён") => run(() => api.put(`/measurements/${mid}`, body), msg),
    remove: (mid) => run(() => api.delete(`/measurements/${mid}`), "Замер удалён"),
    saveStudy: (body, msg = "Данные исследования сохранены") => run(() => api.put(`/studies/${id}`, body), msg),
    complete: () => run(() => api.post(`/studies/${id}/complete`), "Исследование завершено, данные сохранены"),
    reopen: () => run(() => api.post(`/studies/${id}/reopen`), "Исследование продолжено"),
    exportFile: async (fmt) => {
      try {
        const r = await api.get(`/studies/${id}/export/${fmt}`, { params: { tz: -new Date().getTimezoneOffset() }, responseType: "blob" });
        const cd = r.headers["content-disposition"] || "";
        const m = cd.match(/filename\*=UTF-8''([^;]+)/);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(r.data);
        a.download = m ? decodeURIComponent(m[1]) : `report.${fmt}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast.success("Отчёт сформирован");
      } catch (e) {
        toast.error("Не удалось сформировать отчёт");
      }
    },
  };

  if (notFound) return <div className="text-slate-600" data-testid="study-not-found">Исследование не найдено.</div>;
  if (!data) return <div className="text-slate-500" data-testid="study-loading">Загрузка…</div>;

  const { study, measurements, report } = data;
  const active = measurements.find((m) => !m.end_at) || null;

  return (
    <div className="space-y-6 fade-up">
      <StudyHeader study={study} report={report} active={active} offset={offset} busy={busy} actions={actions} />
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList className="bg-white border border-slate-200 h-11 p-1">
          <TabsTrigger value="timer" data-testid="tab-timer" className="data-[state=active]:bg-slate-900 data-[state=active]:text-white">Хронометраж</TabsTrigger>
          <TabsTrigger value="norms" data-testid="tab-norms" className="data-[state=active]:bg-slate-900 data-[state=active]:text-white">Расчёт норм</TabsTrigger>
          <TabsTrigger value="analytics" data-testid="tab-analytics" className="data-[state=active]:bg-slate-900 data-[state=active]:text-white">Аналитика</TabsTrigger>
        </TabsList>
        <TabsContent value="timer" className="space-y-6 mt-6">
          <TimerPanel study={study} active={active} categories={categories} offset={offset} busy={busy}
            measurements={measurements} actions={actions} />
          <MeasurementsTable measurements={measurements} categories={categories} offset={offset} actions={actions} />
        </TabsContent>
        <TabsContent value="norms" className="mt-6">
          <NormsView study={study} report={report} actions={actions} busy={busy} />
        </TabsContent>
        <TabsContent value="analytics" className="mt-6">
          <AnalyticsView report={report} />
        </TabsContent>
      </Tabs>
      <VolumeDialog measurement={volumeFor} categories={categories} onClose={() => setVolumeFor(null)}
        onSave={async (body) => { if (await actions.update(volumeFor.id, body, "Объём сохранён")) setVolumeFor(null); }} />
    </div>
  );
}

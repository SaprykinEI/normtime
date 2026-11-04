import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useApi, errMsg } from "@/lib/api";
import { CategoryIcon, ICONS, KINDS } from "@/lib/format";

const COLORS = ["#2563EB", "#10B981", "#F59E0B", "#8B5CF6", "#0EA5E9", "#14B8A6", "#EF4444", "#EC4899", "#64748B", "#0F172A"];

const CategoryDialog = ({ cat, onClose, onSave }) => {
  const [f, setF] = useState(null);
  useEffect(() => {
    if (cat) setF({ name: cat.name || "", color: cat.color || COLORS[4], icon: cat.icon || "box", kind: cat.kind || "other" });
  }, [cat]);
  if (!f) return null;
  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return toast.error("Укажите название категории");
    onSave(f);
  };
  return (
    <Dialog open={!!cat} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-white max-w-md" data-testid="category-dialog">
        <DialogHeader><DialogTitle>{cat?.id ? "Редактирование категории" : "Новая категория"}</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-1.5"><Label>Название *</Label>
            <Input value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="category-name-input" /></div>
          <div className="space-y-1.5"><Label>Учитывать в расчётах как</Label>
            <Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v })} disabled={cat?.is_default}>
              <SelectTrigger data-testid="category-kind-select"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-white">
                {Object.entries(KINDS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-slate-500">Только «Основная работа» участвует в расчёте производительности.</p>
          </div>
          <div className="space-y-1.5"><Label>Цвет</Label>
            <div className="flex flex-wrap gap-2 items-center">
              {COLORS.map((c) => (
                <button type="button" key={c} onClick={() => setF({ ...f, color: c })} data-testid={`color-${c.slice(1)}`}
                  className={`h-8 w-8 rounded-full border-2 transition-transform ${f.color === c ? "border-slate-900 scale-110" : "border-white"}`} style={{ background: c }} />
              ))}
              <input type="color" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value.toUpperCase() })} className="h-8 w-10 cursor-pointer" data-testid="category-color-input" />
            </div>
          </div>
          <div className="space-y-1.5"><Label>Значок</Label>
            <div className="grid grid-cols-8 gap-1.5">
              {Object.keys(ICONS).map((k) => (
                <button type="button" key={k} onClick={() => setF({ ...f, icon: k })} data-testid={`icon-${k}`}
                  className={`h-9 rounded-md border flex items-center justify-center ${f.icon === k ? "border-slate-900 bg-slate-100" : "border-slate-200"}`}>
                  <CategoryIcon icon={k} style={{ color: f.color }} />
                </button>
              ))}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Отмена</Button>
            <Button type="submit" className="bg-slate-900 hover:bg-slate-800" data-testid="category-save-button">Сохранить</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default function CategoriesPage() {
  const api = useApi();
  const [cats, setCats] = useState([]);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const load = () => api.get("/categories").then((r) => setCats(r.data)).catch((e) => toast.error(errMsg(e)));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (f) => {
    try {
      if (editing.id) await api.put(`/categories/${editing.id}`, f); else await api.post("/categories", f);
      toast.success("Категория сохранена");
      setEditing(null);
      load();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async () => {
    try {
      await api.delete(`/categories/${deleting.id}`);
      toast.success("Категория удалена");
      load();
    } catch (e) { toast.error(errMsg(e)); }
    setDeleting(null);
  };

  return (
    <div className="space-y-6 fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="caption">Справочник</div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 mt-1">Типы процессов</h1>
          <p className="text-slate-500 mt-2 max-w-2xl">Четыре стандартные категории нельзя удалить, но можно переименовать. Собственные категории отнесите к одной из групп для расчётов.</p>
        </div>
        <Button className="bg-slate-900 hover:bg-slate-800" onClick={() => setEditing({})} data-testid="add-category-button"><Plus className="h-4 w-4 mr-1.5" />Добавить категорию</Button>
      </div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {cats.map((c) => (
          <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-4" data-testid={`category-card-${c.order}`}>
            <div className="h-11 w-11 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: `${c.color}1F` }}>
              <CategoryIcon icon={c.icon} className="h-5 w-5" style={{ color: c.color }} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-slate-900">{c.name}</div>
              <div className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                {c.is_default && <Lock className="h-3 w-3" />}{c.is_default ? "Стандартная" : "Собственная"} · {KINDS[c.kind].short}
              </div>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditing(c)} data-testid={`edit-category-${c.order}`}><Pencil className="h-4 w-4" /></Button>
              {!c.is_default && <Button variant="ghost" size="icon" className="h-8 w-8 text-red-600" onClick={() => setDeleting(c)} data-testid={`delete-category-${c.order}`}><Trash2 className="h-4 w-4" /></Button>}
            </div>
          </div>
        ))}
      </div>
      <CategoryDialog cat={editing} onClose={() => setEditing(null)} onSave={save} />
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent className="bg-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить категорию «{deleting?.name}»?</AlertDialogTitle>
            <AlertDialogDescription>Категорию, используемую в замерах, удалить нельзя.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 hover:bg-red-700" onClick={remove} data-testid="delete-category-confirm">Удалить</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

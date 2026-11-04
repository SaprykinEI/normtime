import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { UserButton } from "@clerk/react";
import { Timer, PlusCircle, History, BarChart3, SlidersHorizontal, Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

const NAV = [
  { to: "/", label: "Новое исследование", icon: PlusCircle, id: "new", end: true },
  { to: "/studies", label: "Исследования", icon: History, id: "studies" },
  { to: "/analytics", label: "Аналитика", icon: BarChart3, id: "analytics" },
  { to: "/categories", label: "Типы процессов", icon: SlidersHorizontal, id: "categories" },
];

const Brand = () => (
  <div className="flex items-center gap-3 px-5 h-16">
    <div className="h-9 w-9 rounded-lg bg-blue-600 flex items-center justify-center">
      <Timer className="h-5 w-5 text-white" />
    </div>
    <div>
      <div className="font-heading font-bold text-white text-lg leading-none">НормаСмена</div>
      <div className="text-[11px] text-slate-400 mt-1">хронометраж и нормы</div>
    </div>
  </div>
);

const NavItems = ({ onClick }) => (
  <nav className="flex-1 px-3 py-4 space-y-1">
    {NAV.map(({ to, label, icon: Icon, id, end }) => (
      <NavLink key={to} to={to} end={end} onClick={onClick} data-testid={`nav-link-${id}`}
        className={({ isActive }) =>
          `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
            isActive ? "bg-slate-800 text-white" : "text-slate-400 hover:text-white hover:bg-slate-800/60"}`}>
        <Icon className="h-4 w-4" />
        {label}
      </NavLink>
    ))}
  </nav>
);

const SidebarBody = ({ onClick }) => (
  <div className="flex flex-col h-full bg-slate-900">
    <Brand />
    <NavItems onClick={onClick} />
    <div className="p-4 border-t border-slate-800 flex items-center gap-3" data-testid="user-menu">
      <UserButton />
      <span className="text-xs text-slate-400">Учётная запись</span>
    </div>
  </div>
);

export default function Layout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen flex bg-slate-50">
      <aside className="hidden lg:block w-64 flex-shrink-0 sticky top-0 h-screen border-r border-slate-800">
        <SidebarBody />
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="p-0 w-64 border-slate-800 bg-slate-900 [&>button]:text-white [&>button]:opacity-80">
          <SheetTitle className="sr-only">Навигация</SheetTitle>
          <SidebarBody onClick={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden h-14 bg-slate-900 flex items-center justify-between px-4 sticky top-0 z-30">
          <button onClick={() => setOpen(true)} className="text-white p-1" data-testid="mobile-menu-button" aria-label="Меню">
            <Menu className="h-6 w-6" />
          </button>
          <span className="font-heading font-bold text-white">НормаСмена</span>
          <UserButton />
        </header>
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1500px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

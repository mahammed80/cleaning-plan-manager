import { CalendarDays, DoorOpen, LayoutDashboard, LogOut, Menu, ShieldCheck, type LucideIcon } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { BrandMark } from '@/components/layout/BrandMark';
import { QrPrintSheet } from '@/components/rooms/QrPrintSheet';
import { IconButton } from '@/components/ui/Button';
import { formatServiceDate } from '@/lib/dates';
import { cn, initials } from '@/lib/format';
import { useAppContext } from '@/lib/queries';
import type { RoomDTO, UserDTO } from '@/lib/types';
import { useAuth } from '@/store/auth';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/rooms', label: 'Rooms & schedules', icon: DoorOpen, end: false },
  { to: '/proof-trail', label: 'Proof trail', icon: ShieldCheck, end: false },
];

interface PrintContextValue {
  printRooms: (rooms: RoomDTO[]) => void;
}

const PrintContext = createContext<PrintContextValue | null>(null);

/** Opens the browser print dialog with a sheet of QR cards for the given rooms. */
export function usePrintRooms(): (rooms: RoomDTO[]) => void {
  const context = useContext(PrintContext);
  if (!context) throw new Error('usePrintRooms must be used inside AppShell');
  return context.printRooms;
}

function SidebarContent({
  user,
  onNavigate,
  onSignOut,
}: {
  user: UserDTO | null;
  onNavigate: () => void;
  onSignOut: () => void;
}) {
  return (
    <>
      <div className="flex items-center gap-2.5 px-5 pb-6 pt-6">
        <BrandMark />
        <div className="min-w-0">
          <p className="truncate text-[16px] font-bold leading-5 tracking-[-0.01em] text-ink">Cleaning Plan</p>
          <p className="mt-0.5 text-[12px] font-medium text-ink-muted">Admin dashboard</p>
        </div>
      </div>

      <nav className="flex flex-col gap-1 px-3" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-field px-3 py-2.5 text-[14px] font-semibold transition-colors duration-150',
                isActive ? 'bg-accent-soft text-accent-ink' : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
              )
            }
          >
            <item.icon size={18} strokeWidth={1.75} aria-hidden="true" />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto border-t border-hairline p-4">
        {user ? (
          <div className="flex items-center gap-3">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[12px] font-bold text-accent-ink"
              aria-hidden="true"
            >
              {initials(user.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-ink">{user.name}</p>
              <p className="truncate text-[12px] text-ink-muted">{user.email}</p>
            </div>
            <IconButton label="Sign out" icon={LogOut} onClick={onSignOut} />
          </div>
        ) : null}
      </div>
    </>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const { today, timezone } = useAppContext();
  const [navOpen, setNavOpen] = useState(false);
  const [printQueue, setPrintQueue] = useState<RoomDTO[] | null>(null);

  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNavOpen(false);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [navOpen]);

  const printRooms = useCallback((rooms: RoomDTO[]) => setPrintQueue(rooms), []);

  useEffect(() => {
    if (!printQueue) return;
    const clear = () => setPrintQueue(null);
    window.addEventListener('afterprint', clear);
    const timer = window.setTimeout(() => window.print(), 80);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', clear);
    };
  }, [printQueue]);

  return (
    <PrintContext.Provider value={{ printRooms }}>
      <div className="app-chrome flex min-h-dvh">
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-hairline bg-surface lg:flex">
          <SidebarContent user={user} onNavigate={() => undefined} onSignOut={() => logout()} />
        </aside>

        {navOpen ? (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              aria-label="Close navigation"
              className="absolute inset-0 bg-ink/40"
              onClick={() => setNavOpen(false)}
            />
            <aside className="relative z-10 flex h-full w-64 flex-col bg-surface shadow-[0_16px_40px_-12px_rgba(27,36,34,0.35)]">
              <SidebarContent user={user} onNavigate={() => setNavOpen(false)} onSignOut={() => logout()} />
            </aside>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-hairline bg-canvas px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2">
              <IconButton
                label="Open navigation"
                icon={Menu}
                className="-ml-2 lg:hidden"
                onClick={() => setNavOpen(true)}
              />
              <span className="flex items-center gap-2 lg:hidden">
                <BrandMark size="sm" />
                <span className="truncate text-[15px] font-bold tracking-[-0.01em] text-ink">Cleaning Plan</span>
              </span>
            </div>
            <div className="flex items-center gap-2 text-[13px]">
              <CalendarDays size={15} strokeWidth={1.75} className="text-ink-muted" aria-hidden="true" />
              <span className="font-medium text-ink">{formatServiceDate(today)}</span>
              <span className="hidden text-ink-muted sm:inline">{timezone}</span>
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <Outlet />
          </main>
        </div>
      </div>
      {printQueue ? <QrPrintSheet rooms={printQueue} /> : null}
    </PrintContext.Provider>
  );
}

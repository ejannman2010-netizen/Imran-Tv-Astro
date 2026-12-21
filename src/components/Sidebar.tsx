import {
  CalendarClock,
  Clock,
  Grid2x2,
  Heart,
  Home,
  Info,
  Radio,
  Search,
  Settings,
  Tv,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { MENU_LABELS, UI_TEXT } from '../data/translations';
import type { AppLanguage, NavView } from '../types/tv';

interface SidebarProps {
  activeView: NavView;
  onSelect: (view: NavView) => void;
  language: AppLanguage;
  isOnline: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  sleepRemainingSec: number | null;
}

const NAV_ITEMS: Array<{ id: NavView; icon: typeof Home }> = [
  { id: 'home', icon: Home },
  { id: 'live', icon: Radio },
  { id: 'channels', icon: Tv },
  { id: 'categories', icon: Grid2x2 },
  { id: 'favorites', icon: Heart },
  { id: 'history', icon: Clock },
  { id: 'epg', icon: CalendarClock },
  { id: 'search', icon: Search },
  { id: 'settings', icon: Settings },
  { id: 'about', icon: Info },
];

export function Sidebar({
  activeView,
  onSelect,
  language,
  isOnline,
  mobileOpen,
  onCloseMobile,
  sleepRemainingSec,
}: SidebarProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const t = UI_TEXT[language];
  const labels = MENU_LABELS[language];

  const timeStr = now.toLocaleTimeString(language === 'ms' ? 'ms-MY' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const dateStr = now.toLocaleDateString(language === 'ms' ? 'ms-MY' : 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const content = (
    <aside className="flex flex-col h-full w-[240px] shrink-0 bg-[#0b0a11] border-r border-violet-500/15 select-none">
      {/* Brand mark */}
      <div className="flex items-center justify-between px-5 pt-5 pb-4">
        <button
          type="button"
          data-focusable="true"
          onClick={() => {
            onSelect('home');
            onCloseMobile();
          }}
          className="flex items-center gap-3 text-left rounded-lg py-1 pr-2 cursor-pointer"
        >
          <img
            src="/src/assets/images/app_icon_mark_1797860990459.jpg"
            alt="IMRAN TV ASTRO"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-lg object-cover border border-violet-500/30 shrink-0"
          />
          <div className="min-w-0">
            <div className="font-display text-[17px] font-bold tracking-tight text-white leading-tight whitespace-nowrap">
              IMRAN TV
            </div>
            <div className="font-display text-[11px] font-semibold tracking-[0.22em] text-violet-400 leading-tight whitespace-nowrap">
              ASTRO
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-violet-300 hover:text-white cursor-pointer"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* 10 Primary Navigation Items */}
      <nav className="flex-1 overflow-y-auto px-3 py-1 space-y-0.5" aria-label="Main TV Navigation">
        {NAV_ITEMS.map(({ id, icon: Icon }) => {
          const active = activeView === id;
          return (
            <button
              key={id}
              type="button"
              data-focusable="true"
              onClick={() => {
                onSelect(id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[14px] font-medium transition-all duration-150 whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-violet-600/22 text-white border border-violet-500/40'
                  : 'text-[#aba4bf] hover:text-white hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-violet-300' : 'text-[#7e7794]'}`} />
              <span className="truncate">{labels[id]}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Clock, Date & Live Internet Status */}
      <div className="px-5 py-4 border-t border-violet-500/12 space-y-2.5">
        <div>
          <div className="font-mono tabular-nums text-[22px] font-semibold text-white tracking-tight leading-none">
            {timeStr}
          </div>
          <div className="text-[12px] text-[#9b95b0] mt-1">{dateStr}</div>
        </div>

        <div className="flex items-center justify-between text-[12px]">
          <div className={`flex items-center gap-1.5 font-medium ${isOnline ? 'text-emerald-400' : 'text-amber-400'}`}>
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>{isOnline ? t.online : t.offline}</span>
          </div>
          {sleepRemainingSec !== null && sleepRemainingSec > 0 && (
            <span className="font-mono tabular-nums text-violet-300">
              {Math.floor(sleepRemainingSec / 60)}:{String(sleepRemainingSec % 60).padStart(2, '0')}
            </span>
          )}
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop / Android TV permanent left sidebar */}
      <div className="hidden lg:block h-screen sticky top-0 shrink-0">{content}</div>

      {/* Mobile / Narrow overlay drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}

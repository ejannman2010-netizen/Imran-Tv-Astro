import {
  Activity,
  BellRing,
  Download,
  Menu,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChannelCard } from './components/ChannelCard';
import { ChannelManagerModal } from './components/ChannelManagerModal';
import { DownloadsAndAbout } from './components/DownloadsAndAbout';
import { EPGView } from './components/EPGView';
import { LivePlayer } from './components/LivePlayer';
import { ParentalPinModal } from './components/ParentalPinModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import {
  CATEGORY_LABELS_EN,
  CHANNEL_CATEGORIES,
  DEFAULT_CHANNELS,
} from './data/channels';
import { MENU_LABELS, UI_TEXT } from './data/translations';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useRemoteNavigation } from './hooks/useRemoteNavigation';
import { useTVStorage } from './hooks/useTVStorage';
import type {
  ChannelCategory,
  ChannelHealth,
  EPGProgramme,
  NavView,
  ReminderEntry,
  TVChannel,
} from './types/tv';

export default function App() {
  const {
    favorites,
    history,
    customChannels,
    reminders,
    settings,
    toggleFavorite,
    clearFavorites,
    recordHistory,
    clearHistory,
    addCustomChannel,
    removeCustomChannel,
    toggleReminder,
    updateSettings,
    toggleChannelLock,
  } = useTVStorage();

  const isOnline = useOnlineStatus();
  const [activeView, setActiveView] = useState<NavView>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<ChannelCategory | 'ALL'>('ALL');
  const [liveStatusFilter, setLiveStatusFilter] = useState<'all' | 'live' | 'unavailable'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showChannelManager, setShowChannelManager] = useState(false);

  // Parental PIN modal state
  const [pinModal, setPinModal] = useState<
    | { mode: 'create' }
    | { mode: 'unlock_channel'; channel: TVChannel }
    | { mode: 'remove_pin' }
    | null
  >(null);

  // Active live channel
  const allChannels = useMemo(
    () => [...DEFAULT_CHANNELS, ...customChannels],
    [customChannels]
  );

  const [activeChannelId, setActiveChannelId] = useState<string>(() => {
    const lastId = history[0]?.channelId;
    return lastId || DEFAULT_CHANNELS[0].id;
  });

  const activeChannel =
    allChannels.find((c) => c.id === activeChannelId) || allChannels[0];

  // Real EPG data from backend XMLTV parser
  const [epgData, setEpgData] = useState<Record<string, EPGProgramme[]>>({});
  const [epgLoading, setEpgLoading] = useState(false);
  const [epgUpdatedAt, setEpgUpdatedAt] = useState<number | null>(null);

  // Real stream health probe data
  const [healthMap, setHealthMap] = useState<Record<string, ChannelHealth>>({});
  const [healthBusy, setHealthBusy] = useState(false);

  // Sleep timer countdown (seconds)
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [toast, setToast] = useState<{ text: string; channel?: TVChannel } | null>(null);
  const playPauseRef = useRef<(() => void) | null>(null);

  const t = UI_TEXT[settings.language];
  const labels = MENU_LABELS[settings.language];

  const loadEPG = useCallback(async () => {
    setEpgLoading(true);
    try {
      const resp = await fetch('/api/epg');
      if (resp.ok) {
        const json = (await resp.json()) as {
          updatedAt?: number;
          channels?: Record<string, EPGProgramme[]>;
        };
        setEpgData(json.channels || {});
        setEpgUpdatedAt(json.updatedAt || Date.now());
      }
    } catch {
      // keep previous cached EPG if offline
    } finally {
      setEpgLoading(false);
    }
  }, []);

  const checkHealth = useCallback(async (force = false) => {
    setHealthBusy(true);
    try {
      const resp = await fetch(`/api/channels/health${force ? '?force=1' : ''}`);
      if (resp.ok) {
        const json = (await resp.json()) as { results?: Record<string, ChannelHealth> };
        if (json.results) setHealthMap(json.results);
      }
    } catch {
      // ignore network error
    } finally {
      setHealthBusy(false);
    }
  }, []);

  useEffect(() => {
    void loadEPG();
    void checkHealth(false);
  }, [loadEPG, checkHealth]);

  // Sleep timer countdown effect
  useEffect(() => {
    if (settings.sleepTimerMinutes <= 0) {
      setSleepRemainingSec(null);
      return;
    }
    setSleepRemainingSec(settings.sleepTimerMinutes * 60);
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(id);
          updateSettings({ sleepTimerMinutes: 0 });
          setActiveView('home');
          setToast({ text: 'Pemasa tidur tamat — siaran dihentikan.' });
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [settings.sleepTimerMinutes, updateSettings]);

  // Program reminder checker
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      reminders.forEach((r: ReminderEntry) => {
        if (r.start <= now && r.start > now - 60000) {
          const ch = allChannels.find((c) => c.id === r.channelId);
          setToast({
            text: `Peringatan: ${r.programmeTitle} sedang bermula di ${r.channelName}!`,
            channel: ch,
          });
        }
      });
    }, 30000);
    return () => window.clearInterval(id);
  }, [reminders, allChannels]);

  // Auto-dismiss toast after 7 seconds
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const getNowAndNext = useCallback(
    (ch: TVChannel) => {
      if (!ch.epgId || !epgData[ch.epgId]) return {};
      const now = Date.now();
      const progs = epgData[ch.epgId];
      const nowIdx = progs.findIndex((p) => p.start <= now && p.stop > now);
      if (nowIdx >= 0) {
        return { nowPlaying: progs[nowIdx], upNext: progs[nowIdx + 1] };
      }
      const nextIdx = progs.findIndex((p) => p.start > now);
      return nextIdx >= 0 ? { upNext: progs[nextIdx] } : {};
    },
    [epgData]
  );

  const openChannel = useCallback(
    (ch: TVChannel, skipLock = false) => {
      const isLocked =
        Boolean(settings.parentalPin) &&
        settings.lockedChannelIds.includes(ch.id) &&
        !skipLock;
      if (isLocked) {
        setPinModal({ mode: 'unlock_channel', channel: ch });
        return;
      }
      setActiveChannelId(ch.id);
      recordHistory(ch.id);
      setActiveView('live');
    },
    [settings.parentalPin, settings.lockedChannelIds, recordHistory]
  );

  const handlePrevChannel = useCallback(() => {
    const idx = allChannels.findIndex((c) => c.id === activeChannel.id);
    const prevIdx = idx <= 0 ? allChannels.length - 1 : idx - 1;
    openChannel(allChannels[prevIdx]);
  }, [allChannels, activeChannel.id, openChannel]);

  const handleNextChannel = useCallback(() => {
    const idx = allChannels.findIndex((c) => c.id === activeChannel.id);
    const nextIdx = idx >= allChannels.length - 1 ? 0 : idx + 1;
    openChannel(allChannels[nextIdx]);
  }, [allChannels, activeChannel.id, openChannel]);

  // Android TV Remote Navigation
  useRemoteNavigation({
    onBack: () => {
      if (pinModal) {
        setPinModal(null);
      } else if (showChannelManager) {
        setShowChannelManager(false);
      } else if (activeView !== 'home') {
        setActiveView('home');
      }
    },
    onHome: () => setActiveView('home'),
    onPlayPause: () => playPauseRef.current?.(),
  });

  const malaysiaChannels = useMemo(
    () => allChannels.filter((c) => c.isMalaysia),
    [allChannels]
  );

  const favoriteChannels = useMemo(
    () => allChannels.filter((c) => favorites.includes(c.id)),
    [allChannels, favorites]
  );

  const historyChannels = useMemo(
    () =>
      history
        .map((h) => ({ entry: h, channel: allChannels.find((c) => c.id === h.channelId) }))
        .filter((x): x is { entry: typeof x.entry; channel: TVChannel } => Boolean(x.channel)),
    [history, allChannels]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allChannels;
    return allChannels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.number.includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.language.toLowerCase().includes(q)
    );
  }, [allChannels, searchQuery]);

  const categoryChannels = useMemo(() => {
    if (selectedCategory === 'ALL') return allChannels;
    return allChannels.filter((c) => c.category === selectedCategory);
  }, [allChannels, selectedCategory]);

  const filteredAllChannels = useMemo(() => {
    if (liveStatusFilter === 'all') return allChannels;
    return allChannels.filter((c) => {
      const st = healthMap[c.id]?.status;
      const isLive = st === 'online';
      return liveStatusFilter === 'live' ? isLive : !isLive;
    });
  }, [allChannels, healthMap, liveStatusFilter]);

  const onlineCount = useMemo(() => {
    const values = Object.values(healthMap);
    if (values.length === 0) {
      return allChannels.filter((c) => !c.requiresMalaysiaIP && c.streamUrl.includes('.m3u8')).length;
    }
    return values.filter((v) => v.status === 'online').length;
  }, [healthMap, allChannels]);

  const unavailableCount = Math.max(0, allChannels.length - onlineCount);

  const lastWatchedChannel = history[0]
    ? allChannels.find((c) => c.id === history[0].channelId)
    : undefined;

  const { nowPlaying: activeNow, upNext: activeNext } = getNowAndNext(activeChannel);

  const renderChannelGrid = (list: TVChannel[]) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {list.map((ch) => {
        const { nowPlaying } = getNowAndNext(ch);
        return (
          <ChannelCard
            key={ch.id}
            channel={ch}
            language={settings.language}
            isActive={activeView === 'live' && ch.id === activeChannel.id}
            isFavorite={favorites.includes(ch.id)}
            isLocked={Boolean(settings.parentalPin) && settings.lockedChannelIds.includes(ch.id)}
            health={healthMap[ch.id]}
            nowPlaying={nowPlaying}
            onPlay={(c) => openChannel(c)}
            onToggleFavorite={toggleFavorite}
          />
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#07070a] text-[#f5f3ff]">
      <Sidebar
        activeView={activeView}
        onSelect={(v) => setActiveView(v)}
        language={settings.language}
        isOnline={isOnline}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        sleepRemainingSec={sleepRemainingSec}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Minimal Top Header Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 bg-[#07070a]/90 backdrop-blur-md border-b border-violet-500/12">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-violet-200 hover:bg-white/10 cursor-pointer shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="font-display text-lg font-semibold text-white truncate whitespace-nowrap">
              {labels[activeView]}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-focusable="true"
              onClick={() => setActiveView('search')}
              aria-label={labels.search}
              className="p-2 rounded-lg text-[#b7b0cc] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
            <PWAInstallButton label={t.installPwa} />
            <button
              type="button"
              data-focusable="true"
              onClick={() => setActiveView('about')}
              className="hidden sm:flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#161322] hover:bg-[#201b32] border border-violet-500/25 text-violet-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Pasang App</span>
            </button>
          </div>
        </header>

        {/* Main TV Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {/* 1. HOME VIEW */}
          {activeView === 'home' && (
            <div className="space-y-9 tv-view-enter">
              {/* Dominant Live TV Hero Banner */}
              <section className="relative rounded-2xl overflow-hidden border border-violet-500/25 min-h-[280px] sm:min-h-[340px] flex items-end">
                <img
                  src="/src/assets/images/hero_cinema_backdrop_1797860989121.jpg"
                  alt="IMRAN TV ASTRO studio stage"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#07070a]/96 via-[#07070a]/78 to-transparent" />
                <div className="relative z-10 p-6 sm:p-10 max-w-2xl">
                  <div className="flex items-center gap-2.5 text-xs font-medium text-violet-300">
                    <Radio className="w-4 h-4 text-red-400" />
                    <span>LIVE TV DIGITAL</span>
                    <span aria-hidden="true" className="text-violet-600">·</span>
                    <span className="font-mono tabular-nums">{onlineCount} / {allChannels.length} Active</span>
                  </div>
                  <h1 className="font-display text-3xl sm:text-5xl font-bold text-white tracking-tight leading-[1.08] mt-3">
                    IMRAN TV ASTRO
                  </h1>
                  <p className="text-sm sm:text-base text-[#d0c9e3] mt-2.5 max-w-xl leading-relaxed">
                    {t.slogan} Tonton saluran rasmi percuma Malaysia dan antarabangsa secara langsung
                    pada Android TV Box TX6, telefon pintar dan pelayar.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => openChannel(activeChannel)}
                      className="flex items-center gap-2 px-5 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-white" />
                      <span>{t.watchNow} · {activeChannel.name}</span>
                    </button>

                    {lastWatchedChannel && lastWatchedChannel.id !== activeChannel.id && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => openChannel(lastWatchedChannel)}
                        className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-violet-400/25 text-white text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>{t.resumeLast}: {lastWatchedChannel.name}</span>
                      </button>
                    )}
                  </div>
                </div>
              </section>

              {/* Featured Malaysia Channels */}
              <section className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                      {t.malaysiaChannels}
                    </h2>
                    <p className="text-xs text-[#9b95b0] mt-0.5">
                      RTMKlik &amp; myFreeview — TV1, TV2, TV3, TV Okey, Sukan RTM, TV6, Berita RTM &amp; lain-lain
                    </p>
                  </div>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => setActiveView('channels')}
                    className="text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap cursor-pointer"
                  >
                    Lihat semua ({allChannels.length})
                  </button>
                </div>
                {renderChannelGrid(malaysiaChannels.slice(0, 8))}
              </section>

              {/* Visual Category Spotlights */}
              <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => {
                    setSelectedCategory('Sukan');
                    setActiveView('categories');
                  }}
                  className="group relative rounded-2xl overflow-hidden border border-violet-500/20 aspect-[16/7] text-left cursor-pointer"
                >
                  <img
                    src="/src/assets/images/sports_channel_bg_1797860992378.jpg"
                    alt="Sports live channels"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#07070a]/90 via-[#07070a]/55 to-transparent" />
                  <div className="relative z-10 h-full p-6 flex flex-col justify-end">
                    <div className="text-xs text-violet-300 font-medium">Sukan Langsung</div>
                    <div className="font-display text-2xl font-bold text-white mt-1">Sukan RTM &amp; Red Bull TV</div>
                  </div>
                </button>

                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => {
                    setSelectedCategory('Dokumentari');
                    setActiveView('categories');
                  }}
                  className="group relative rounded-2xl overflow-hidden border border-violet-500/20 aspect-[16/7] text-left cursor-pointer"
                >
                  <img
                    src="/src/assets/images/documentary_earth_bg_1797860992997.jpg"
                    alt="Documentary live channels"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#07070a]/90 via-[#07070a]/55 to-transparent" />
                  <div className="relative z-10 h-full p-6 flex flex-col justify-end">
                    <div className="text-xs text-violet-300 font-medium">Dokumentari HD</div>
                    <div className="font-display text-2xl font-bold text-white mt-1">Adventure Earth, DW &amp; CGTN</div>
                  </div>
                </button>
              </section>

              {/* Remote Control Tip */}
              <div className="text-xs text-[#7f7894] font-mono text-center pt-2">
                {t.remoteHint}
              </div>
            </div>
          )}

          {/* 2. LIVE TV PLAYER VIEW */}
          {activeView === 'live' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 tv-view-enter">
              <div className="xl:col-span-9 min-w-0">
                <LivePlayer
                  channel={activeChannel}
                  language={settings.language}
                  autoplay={settings.autoplay}
                  qualityPref={settings.qualityPref}
                  lowBandwidthMode={settings.lowBandwidthMode}
                  autoReconnect={settings.autoReconnect}
                  useServerProxy={settings.useServerProxy}
                  isFavorite={favorites.includes(activeChannel.id)}
                  nowPlaying={activeNow}
                  upNext={activeNext}
                  onToggleFavorite={toggleFavorite}
                  onPrevChannel={handlePrevChannel}
                  onNextChannel={handleNextChannel}
                  onQualityChange={(q) => updateSettings({ qualityPref: q })}
                  exposePlayPause={(fn) => {
                    playPauseRef.current = fn;
                  }}
                />
              </div>

              {/* Right Channel Quick-Switch Rail */}
              <div className="xl:col-span-3 rounded-2xl bg-[#0e0c16] border border-violet-500/15 p-3.5 max-h-[calc(100vh-140px)] flex flex-col">
                <div className="flex items-center justify-between px-1.5 pb-2.5 mb-2 border-b border-violet-500/12">
                  <span className="font-display text-sm font-semibold text-white">
                    {t.allChannels} ({allChannels.length})
                  </span>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => setShowChannelManager(true)}
                    className="p-1.5 rounded-lg text-violet-300 hover:bg-violet-600/20 cursor-pointer"
                    aria-label={t.addChannel}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <div className="overflow-y-auto space-y-1 pr-1 flex-1">
                  {allChannels.map((ch) => {
                    const active = ch.id === activeChannel.id;
                    const h = healthMap[ch.id];
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        data-focusable="true"
                        onClick={() => openChannel(ch)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-violet-600/25 text-white border border-violet-400/45'
                            : 'text-[#c2bbd4] hover:bg-white/[0.05] border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono tabular-nums text-[11px] text-violet-300 w-7 shrink-0">
                            {ch.number}
                          </span>
                          <span className="text-[13px] font-medium truncate">{ch.name}</span>
                        </div>
                        <span
                          className={`text-[10px] font-semibold shrink-0 ${
                            h?.status === 'online'
                              ? 'text-emerald-400'
                              : h?.status === 'offline' || h?.status === 'geo_blocked'
                              ? 'text-rose-300'
                              : ch.requiresMalaysiaIP
                              ? 'text-amber-300'
                              : 'text-[#7f7894]'
                          }`}
                        >
                          {h?.status === 'online'
                            ? 'LIVE'
                            : h?.status === 'offline' || h?.status === 'geo_blocked'
                            ? 'Live tiada'
                            : ch.requiresMalaysiaIP
                            ? 'Live tiada'
                            : 'LIVE'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 3. ALL CHANNELS VIEW */}
          {activeView === 'channels' && (
            <div className="space-y-6 tv-view-enter">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    {labels.channels}
                  </h1>
                  <p className="text-sm text-[#9b95b0] mt-1">
                    {allChannels.length} saluran · {onlineCount} LIVE aktif · {unavailableCount} Live tiada
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex gap-1 p-1 rounded-lg bg-[#12101a] border border-violet-500/20">
                    {(
                      [
                        ['all', `Semua (${allChannels.length})`],
                        ['live', `LIVE (${onlineCount})`],
                        ['unavailable', `Live tiada (${unavailableCount})`],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        data-focusable="true"
                        onClick={() => setLiveStatusFilter(key)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          liveStatusFilter === key
                            ? 'bg-violet-600 text-white'
                            : 'text-[#a8a1bd] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    data-focusable="true"
                    disabled={healthBusy}
                    onClick={() => void checkHealth(true)}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#161321] hover:bg-[#201b32] border border-violet-500/25 text-xs font-medium text-violet-100 cursor-pointer disabled:opacity-60"
                  >
                    <Activity className="w-4 h-4" />
                    <span>{healthBusy ? 'Menyemak...' : t.checkStreams}</span>
                  </button>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => setShowChannelManager(true)}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t.addChannel}</span>
                  </button>
                </div>
              </div>

              {renderChannelGrid(filteredAllChannels)}

              {customChannels.length > 0 && (
                <div className="rounded-xl bg-[#100e17] border border-violet-500/15 p-5 space-y-3">
                  <h2 className="font-display text-base font-semibold text-white">
                    Saluran Tersuai Anda ({customChannels.length})
                  </h2>
                  <div className="space-y-2">
                    {customChannels.map((ch) => (
                      <div
                        key={ch.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#0a0910] border border-violet-500/10"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white truncate">{ch.name}</div>
                          <div className="text-xs font-mono text-[#8d86a3] truncate">{ch.streamUrl}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeCustomChannel(ch.id)}
                          className="p-2 text-rose-400 hover:bg-rose-500/15 rounded-lg cursor-pointer"
                          aria-label="Delete custom channel"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. CATEGORIES VIEW */}
          {activeView === 'categories' && (
            <div className="space-y-6 tv-view-enter">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {labels.categories}
                </h1>
                <p className="text-sm text-[#9b95b0] mt-1">
                  Pilih kategori televisyen mengikut minat anda.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => setSelectedCategory('ALL')}
                  className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors cursor-pointer ${
                    selectedCategory === 'ALL'
                      ? 'bg-violet-600 text-white border-violet-400'
                      : 'bg-[#12101a] text-[#bbb4ce] border-violet-500/15 hover:text-white'
                  }`}
                >
                  Semua ({allChannels.length})
                </button>
                {CHANNEL_CATEGORIES.map((cat) => {
                  const count = allChannels.filter((c) => c.category === cat).length;
                  const label = settings.language === 'ms' ? cat : CATEGORY_LABELS_EN[cat];
                  return (
                    <button
                      key={cat}
                      type="button"
                      data-focusable="true"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-violet-600 text-white border-violet-400'
                          : 'bg-[#12101a] text-[#bbb4ce] border-violet-500/15 hover:text-white'
                      }`}
                    >
                      {label} ({count})
                    </button>
                  );
                })}
              </div>

              {renderChannelGrid(categoryChannels)}
            </div>
          )}

          {/* 5. FAVORITES VIEW */}
          {activeView === 'favorites' && (
            <div className="space-y-6 tv-view-enter">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {labels.favorites} ({favoriteChannels.length})
                </h1>
                {favoriteChannels.length > 0 && (
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={clearFavorites}
                    className="text-xs text-[#9b95b0] hover:text-white cursor-pointer"
                  >
                    {t.clearFavorites}
                  </button>
                )}
              </div>

              {favoriteChannels.length === 0 ? (
                <div className="rounded-2xl bg-[#100e17] border border-violet-500/15 p-12 text-center">
                  <p className="text-sm text-[#a8a1bd]">{t.noFavorites}</p>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => setActiveView('channels')}
                    className="mt-4 px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white cursor-pointer"
                  >
                    Jelajah Saluran
                  </button>
                </div>
              ) : (
                renderChannelGrid(favoriteChannels)
              )}
            </div>
          )}

          {/* 6. HISTORY VIEW */}
          {activeView === 'history' && (
            <div className="space-y-6 tv-view-enter">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {labels.history}
                </h1>
                {historyChannels.length > 0 && (
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={clearHistory}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-[#d1cbe2] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t.clearHistory}</span>
                  </button>
                )}
              </div>

              {historyChannels.length === 0 ? (
                <div className="rounded-2xl bg-[#100e17] border border-violet-500/15 p-12 text-center">
                  <p className="text-sm text-[#a8a1bd]">{t.noHistory}</p>
                </div>
              ) : (
                <div className="space-y-2.5 max-w-4xl">
                  {historyChannels.map(({ entry, channel }) => (
                    <button
                      key={`${channel.id}-${entry.watchedAt}`}
                      type="button"
                      data-focusable="true"
                      onClick={() => openChannel(channel)}
                      className="w-full flex items-center justify-between gap-4 p-4 rounded-xl bg-[#100e17] hover:bg-[#171422] border border-violet-500/15 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div
                          className="w-16 h-10 rounded-lg flex items-center justify-center font-display font-bold text-sm text-white shrink-0"
                          style={{
                            background: `linear-gradient(135deg, ${channel.accentFrom}, ${channel.accentTo})`,
                          }}
                        >
                          {channel.shortCode}
                        </div>
                        <div className="min-w-0">
                          <div className="font-display font-semibold text-white truncate">{channel.name}</div>
                          <div className="text-xs text-[#9b95b0]">
                            CH {channel.number} · {channel.category}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs text-[#8e87a6] shrink-0">
                        {new Date(entry.watchedAt).toLocaleString(
                          settings.language === 'ms' ? 'ms-MY' : 'en-GB',
                          { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 7. EPG VIEW */}
          {activeView === 'epg' && (
            <EPGView
              channels={allChannels}
              epgData={epgData}
              epgLoading={epgLoading}
              epgUpdatedAt={epgUpdatedAt}
              language={settings.language}
              reminders={reminders}
              onRefresh={() => void loadEPG()}
              onPlayChannel={(c) => openChannel(c)}
              onToggleReminder={toggleReminder}
            />
          )}

          {/* 8. SMART SEARCH VIEW */}
          {activeView === 'search' && (
            <div className="space-y-6 tv-view-enter">
              <div className="max-w-2xl">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mb-3">
                  {labels.search}
                </h1>
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-violet-300" />
                  <input
                    type="search"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.searchPlaceholder}
                    className="w-full pl-12 pr-4 py-3.5 rounded-xl bg-[#12101a] border border-violet-500/30 text-white placeholder-[#7f7894] focus:outline-none focus:border-violet-400 text-base"
                  />
                </div>
              </div>

              {searchResults.length === 0 ? (
                <div className="rounded-xl bg-[#100e17] border border-violet-500/15 p-10 text-center text-sm text-[#9b95b0]">
                  {t.noResults}
                </div>
              ) : (
                renderChannelGrid(searchResults)
              )}
            </div>
          )}

          {/* 9. SETTINGS VIEW */}
          {activeView === 'settings' && (
            <SettingsView
              settings={settings}
              channels={allChannels}
              favoritesCount={favorites.length}
              historyCount={history.length}
              healthBusy={healthBusy}
              onUpdateSettings={updateSettings}
              onToggleChannelLock={toggleChannelLock}
              onOpenSetPin={() => setPinModal({ mode: 'create' })}
              onRemovePin={() => setPinModal({ mode: 'remove_pin' })}
              onClearHistory={clearHistory}
              onClearFavorites={clearFavorites}
              onCheckHealth={() => void checkHealth(true)}
            />
          )}

          {/* 10. ABOUT & DOWNLOADS VIEW */}
          {activeView === 'about' && (
            <DownloadsAndAbout totalChannels={allChannels.length} onlineCount={onlineCount} />
          )}
        </main>
      </div>

      {/* Modals */}
      {showChannelManager && (
        <ChannelManagerModal
          onClose={() => setShowChannelManager(false)}
          onAddChannels={(newChannels) => {
            newChannels.forEach((ch) => addCustomChannel(ch));
            setToast({ text: `${newChannels.length} saluran baharu berjaya ditambah.` });
          }}
        />
      )}

      {pinModal?.mode === 'create' && (
        <ParentalPinModal
          title={t.setPin}
          subtitle="Masukkan 4 digit PIN baharu untuk Kawalan Ibu Bapa."
          expectedPin={null}
          wrongPinMessage={t.wrongPin}
          onSuccess={(pin) => {
            updateSettings({ parentalPin: pin });
            setPinModal(null);
            setToast({ text: 'PIN Kawalan Ibu Bapa berjaya disimpan.' });
          }}
          onClose={() => setPinModal(null)}
        />
      )}

      {pinModal?.mode === 'unlock_channel' && (
        <ParentalPinModal
          title={t.enterPin}
          subtitle={`Saluran ${pinModal.channel.name} dikunci dengan Kawalan Ibu Bapa.`}
          expectedPin={settings.parentalPin}
          wrongPinMessage={t.wrongPin}
          onSuccess={() => {
            const target = pinModal.channel;
            setPinModal(null);
            openChannel(target, true);
          }}
          onClose={() => setPinModal(null)}
        />
      )}

      {pinModal?.mode === 'remove_pin' && (
        <ParentalPinModal
          title={t.removePin}
          subtitle="Sahkan PIN semasa untuk mematikan Kawalan Ibu Bapa."
          expectedPin={settings.parentalPin}
          wrongPinMessage={t.wrongPin}
          onSuccess={() => {
            updateSettings({ parentalPin: null, lockedChannelIds: [] });
            setPinModal(null);
            setToast({ text: 'Kawalan Ibu Bapa dimatikan.' });
          }}
          onClose={() => setPinModal(null)}
        />
      )}

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-xl">
          <WifiOff className="w-4 h-4" />
          <span>Mod Luar Talian — Tiada sambungan internet.</span>
        </div>
      )}

      {/* Notification / Reminder Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl bg-[#181427] border border-violet-400/45 shadow-2xl p-4 flex items-start gap-3">
          <BellRing className="w-5 h-5 text-violet-300 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-sm text-white leading-snug">{toast.text}</p>
            {toast.channel && (
              <button
                type="button"
                onClick={() => {
                  if (toast.channel) openChannel(toast.channel);
                  setToast(null);
                }}
                className="mt-2 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white cursor-pointer"
              >
                Tonton Sekarang
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-[#9b95b0] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

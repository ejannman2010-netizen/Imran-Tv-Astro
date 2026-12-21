import { useCallback, useEffect, useState } from 'react';
import type { AppSettings, HistoryEntry, ReminderEntry, TVChannel } from '../types/tv';

const KEYS = {
  favorites: 'imrantv_favorites_v1',
  history: 'imrantv_history_v1',
  customChannels: 'imrantv_custom_channels_v1',
  reminders: 'imrantv_reminders_v1',
  settings: 'imrantv_settings_v1',
};

const DEFAULT_SETTINGS: AppSettings = {
  language: 'ms',
  autoplay: true,
  qualityPref: 'auto',
  lowBandwidthMode: false,
  sleepTimerMinutes: 0,
  parentalPin: null,
  lockedChannelIds: [],
  lockedCategories: [],
  autoReconnect: true,
  useServerProxy: true,
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useTVStorage() {
  const [favorites, setFavorites] = useState<string[]>(() =>
    readStorage<string[]>(KEYS.favorites, ['rtm-tv1', 'rtm-tv2', 'rtm-sukan', 'iqraa-quran'])
  );
  const [history, setHistory] = useState<HistoryEntry[]>(() =>
    readStorage<HistoryEntry[]>(KEYS.history, [])
  );
  const [customChannels, setCustomChannels] = useState<TVChannel[]>(() =>
    readStorage<TVChannel[]>(KEYS.customChannels, [])
  );
  const [reminders, setReminders] = useState<ReminderEntry[]>(() =>
    readStorage<ReminderEntry[]>(KEYS.reminders, [])
  );
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...readStorage<Partial<AppSettings>>(KEYS.settings, {}),
  }));

  useEffect(() => {
    try { localStorage.setItem(KEYS.favorites, JSON.stringify(favorites)); } catch { /* ignore */ }
  }, [favorites]);

  useEffect(() => {
    try { localStorage.setItem(KEYS.history, JSON.stringify(history)); } catch { /* ignore */ }
  }, [history]);

  useEffect(() => {
    try { localStorage.setItem(KEYS.customChannels, JSON.stringify(customChannels)); } catch { /* ignore */ }
  }, [customChannels]);

  useEffect(() => {
    try { localStorage.setItem(KEYS.reminders, JSON.stringify(reminders)); } catch { /* ignore */ }
  }, [reminders]);

  useEffect(() => {
    try { localStorage.setItem(KEYS.settings, JSON.stringify(settings)); } catch { /* ignore */ }
  }, [settings]);

  const toggleFavorite = useCallback((channelId: string) => {
    setFavorites((prev) =>
      prev.includes(channelId) ? prev.filter((id) => id !== channelId) : [...prev, channelId]
    );
  }, []);

  const clearFavorites = useCallback(() => setFavorites([]), []);

  const recordHistory = useCallback((channelId: string) => {
    setHistory((prev) => {
      const next = [{ channelId, watchedAt: Date.now() }, ...prev.filter((h) => h.channelId !== channelId)];
      return next.slice(0, 40);
    });
  }, []);

  const clearHistory = useCallback(() => setHistory([]), []);

  const addCustomChannel = useCallback((channel: TVChannel) => {
    setCustomChannels((prev) => [...prev, { ...channel, isCustom: true }]);
  }, []);

  const removeCustomChannel = useCallback((channelId: string) => {
    setCustomChannels((prev) => prev.filter((c) => c.id !== channelId));
    setFavorites((prev) => prev.filter((id) => id !== channelId));
  }, []);

  const toggleReminder = useCallback((entry: ReminderEntry) => {
    setReminders((prev) => {
      const exists = prev.some((r) => r.id === entry.id);
      if (exists) return prev.filter((r) => r.id !== entry.id);
      return [...prev, entry].slice(0, 50);
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleChannelLock = useCallback((channelId: string) => {
    setSettings((prev) => {
      const locked = prev.lockedChannelIds.includes(channelId)
        ? prev.lockedChannelIds.filter((id) => id !== channelId)
        : [...prev.lockedChannelIds, channelId];
      return { ...prev, lockedChannelIds: locked };
    });
  }, []);

  return {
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
  };
}

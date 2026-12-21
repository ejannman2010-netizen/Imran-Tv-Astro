import {
  Activity,
  Lock,
  Moon,
  Shield,
  Trash2,
  Unlock,
} from 'lucide-react';
import { UI_TEXT } from '../data/translations';
import type {
  AppLanguage,
  AppSettings,
  StreamQualityPref,
  TVChannel,
} from '../types/tv';

interface SettingsViewProps {
  settings: AppSettings;
  channels: TVChannel[];
  favoritesCount: number;
  historyCount: number;
  healthBusy: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onToggleChannelLock: (channelId: string) => void;
  onOpenSetPin: () => void;
  onRemovePin: () => void;
  onClearHistory: () => void;
  onClearFavorites: () => void;
  onCheckHealth: () => void;
}

const SLEEP_OPTIONS = [0, 15, 30, 60, 90, 120];
const QUALITY_OPTIONS: StreamQualityPref[] = ['auto', '360p', '480p', '720p', '1080p'];

export function SettingsView({
  settings,
  channels,
  favoritesCount,
  historyCount,
  healthBusy,
  onUpdateSettings,
  onToggleChannelLock,
  onOpenSetPin,
  onRemovePin,
  onClearHistory,
  onClearFavorites,
  onCheckHealth,
}: SettingsViewProps) {
  const t = UI_TEXT[settings.language];

  const ToggleRow = ({
    label,
    desc,
    checked,
    onChange,
  }: {
    label: string;
    desc: string;
    checked: boolean;
    onChange: (val: boolean) => void;
  }) => (
    <div className="flex items-center justify-between gap-4 py-3.5 border-b border-violet-500/10 last:border-b-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-white">{label}</div>
        <div className="text-xs text-[#9b95b0] mt-0.5">{desc}</div>
      </div>
      <button
        type="button"
        data-focusable="true"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-12 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
          checked ? 'bg-violet-600' : 'bg-white/15'
        }`}
      >
        <span
          className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );

  return (
    <div className="space-y-6 tv-view-enter max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
          {settings.language === 'ms' ? 'Tetapan' : 'Settings'}
        </h1>
        <p className="text-sm text-[#9b95b0] mt-1">
          Konfigurasi pemain video, bahasa, pemasa tidur dan kawalan ibu bapa.
        </p>
      </div>

      {/* Language & Theme */}
      <div className="rounded-xl bg-[#100e17] border border-violet-500/15 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-white">{t.language}</div>
            <div className="text-xs text-[#9b95b0] mt-0.5">Bahasa Melayu / English</div>
          </div>
          <div className="flex gap-1 p-1 rounded-lg bg-[#09080e] border border-violet-500/20">
            {(['ms', 'en'] as AppLanguage[]).map((lang) => (
              <button
                key={lang}
                type="button"
                data-focusable="true"
                onClick={() => onUpdateSettings({ language: lang })}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  settings.language === lang
                    ? 'bg-violet-600 text-white'
                    : 'text-[#9b95b0] hover:text-white'
                }`}
              >
                {lang === 'ms' ? 'Bahasa Melayu' : 'English'}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-violet-500/10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-white">Tema Paparan</div>
            <div className="text-xs text-[#9b95b0] mt-0.5">Obsidian Hitam &amp; Ungu Diraja (Aktif)</div>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-full bg-[#07070a] border border-white/25" />
            <span className="w-5 h-5 rounded-full bg-violet-600 border border-violet-300/40" />
            <span className="text-xs text-violet-300 font-medium">Premium Dark</span>
          </div>
        </div>
      </div>

      {/* Streaming & Playback */}
      <div className="rounded-xl bg-[#100e17] border border-violet-500/15 px-5 py-2">
        <ToggleRow
          label={t.autoplay}
          desc="Mulakan siaran terus apabila saluran dipilih."
          checked={settings.autoplay}
          onChange={(v) => onUpdateSettings({ autoplay: v })}
        />
        <ToggleRow
          label={t.autoReconnect}
          desc="Cuba sambung semula secara automatik jika rangkaian terputus."
          checked={settings.autoReconnect}
          onChange={(v) => onUpdateSettings({ autoReconnect: v })}
        />
        <ToggleRow
          label={t.slowInternet}
          desc="Hadkan kualiti ke 360p/480p untuk jimat data dan elak buffering."
          checked={settings.lowBandwidthMode}
          onChange={(v) => onUpdateSettings({ lowBandwidthMode: v })}
        />
        <ToggleRow
          label={t.connectorProxy}
          desc="Gunakan penyambung pelayan bagi elak sekatan CORS &amp; Referer RTM."
          checked={settings.useServerProxy}
          onChange={(v) => onUpdateSettings({ useServerProxy: v })}
        />

        <div className="py-3.5 border-t border-violet-500/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-white">{t.autoQuality}</div>
            <div className="text-xs text-[#9b95b0] mt-0.5">Kualiti sasaran lalai bagi saluran HLS adaptif.</div>
          </div>
          <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[#09080e] border border-violet-500/20">
            {QUALITY_OPTIONS.map((q) => (
              <button
                key={q}
                type="button"
                data-focusable="true"
                onClick={() => onUpdateSettings({ qualityPref: q })}
                className={`px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                  settings.qualityPref === q
                    ? 'bg-violet-600 text-white'
                    : 'text-[#9b95b0] hover:text-white'
                }`}
              >
                {q === 'auto' ? 'Auto' : q}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Sleep Timer */}
      <div className="rounded-xl bg-[#100e17] border border-violet-500/15 p-5">
        <div className="flex items-center gap-2 text-white font-medium text-sm mb-1">
          <Moon className="w-4 h-4 text-violet-300" />
          <span>{t.sleepTimer}</span>
        </div>
        <p className="text-xs text-[#9b95b0] mb-3.5">
          Hentikan siaran secara automatik selepas tempoh ditetapkan.
        </p>
        <div className="flex flex-wrap gap-2">
          {SLEEP_OPTIONS.map((min) => (
            <button
              key={min}
              type="button"
              data-focusable="true"
              onClick={() => onUpdateSettings({ sleepTimerMinutes: min })}
              className={`px-3.5 py-2 rounded-lg text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                settings.sleepTimerMinutes === min
                  ? 'bg-violet-600 text-white border-violet-400'
                  : 'bg-[#09080e] text-[#c7c0d8] border-violet-500/20 hover:border-violet-400/50'
              }`}
            >
              {min === 0 ? t.sleepOff : `${min} min`}
            </button>
          ))}
        </div>
      </div>

      {/* Parental Control */}
      <div className="rounded-xl bg-[#100e17] border border-violet-500/15 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-white">
              <Shield className="w-4 h-4 text-violet-300" />
              <span>{t.parentalControl}</span>
            </div>
            <p className="text-xs text-[#9b95b0] mt-0.5">
              {settings.parentalPin
                ? 'PIN aktif — pilih saluran yang ingin dikunci di bawah.'
                : 'Tetapkan PIN 4 digit untuk mengunci saluran tertentu.'}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              data-focusable="true"
              onClick={onOpenSetPin}
              className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium cursor-pointer"
            >
              {settings.parentalPin ? t.changePin : t.setPin}
            </button>
            {settings.parentalPin && (
              <button
                type="button"
                data-focusable="true"
                onClick={onRemovePin}
                className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-violet-100 text-xs font-medium cursor-pointer"
              >
                {t.removePin}
              </button>
            )}
          </div>
        </div>

        {settings.parentalPin && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-3 border-t border-violet-500/10 max-h-56 overflow-y-auto pr-1">
            {channels.map((ch) => {
              const locked = settings.lockedChannelIds.includes(ch.id);
              return (
                <button
                  key={ch.id}
                  type="button"
                  data-focusable="true"
                  onClick={() => onToggleChannelLock(ch.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs border transition-colors cursor-pointer ${
                    locked
                      ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                      : 'bg-[#09080e] border-violet-500/15 text-[#c7c0d8] hover:border-violet-400/40'
                  }`}
                >
                  <span className="truncate">{ch.name}</span>
                  {locked ? <Lock className="w-3 h-3 shrink-0" /> : <Unlock className="w-3 h-3 shrink-0 opacity-50" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Maintenance Actions */}
      <div className="rounded-xl bg-[#100e17] border border-violet-500/15 p-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-focusable="true"
          disabled={healthBusy}
          onClick={onCheckHealth}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-violet-600/20 hover:bg-violet-600/30 border border-violet-400/30 text-violet-100 text-xs font-medium cursor-pointer disabled:opacity-60"
        >
          <Activity className="w-4 h-4" />
          <span>{healthBusy ? 'Menyemak...' : t.checkStreams}</span>
        </button>

        <button
          type="button"
          data-focusable="true"
          onClick={onClearFavorites}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-violet-500/15 text-[#d1cbe2] text-xs font-medium cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
          <span>{t.clearFavorites} ({favoritesCount})</span>
        </button>

        <button
          type="button"
          data-focusable="true"
          onClick={onClearHistory}
          className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-violet-500/15 text-[#d1cbe2] text-xs font-medium cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
          <span>{t.clearHistory} ({historyCount})</span>
        </button>
      </div>
    </div>
  );
}

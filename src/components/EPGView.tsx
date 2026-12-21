import { Bell, BellRing, Loader2, Play, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { UI_TEXT } from '../data/translations';
import type { AppLanguage, EPGProgramme, ReminderEntry, TVChannel } from '../types/tv';

interface EPGViewProps {
  channels: TVChannel[];
  epgData: Record<string, EPGProgramme[]>;
  epgLoading: boolean;
  epgUpdatedAt: number | null;
  language: AppLanguage;
  reminders: ReminderEntry[];
  onRefresh: () => void;
  onPlayChannel: (channel: TVChannel) => void;
  onToggleReminder: (entry: ReminderEntry) => void;
}

export function EPGView({
  channels,
  epgData,
  epgLoading,
  epgUpdatedAt,
  language,
  reminders,
  onRefresh,
  onPlayChannel,
  onToggleReminder,
}: EPGViewProps) {
  const t = UI_TEXT[language];
  const epgChannels = channels.filter((c) => c.epgId);
  const [selectedId, setSelectedId] = useState<string>(epgChannels[0]?.id || channels[0]?.id || '');

  const selectedChannel = channels.find((c) => c.id === selectedId) || epgChannels[0];
  const list = selectedChannel?.epgId ? epgData[selectedChannel.epgId] || [] : [];
  const now = Date.now();

  const fmtTime = (ms: number) =>
    new Date(ms).toLocaleTimeString(language === 'ms' ? 'ms-MY' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

  return (
    <div className="space-y-6 tv-view-enter">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            TV Guide (EPG)
          </h1>
          <p className="text-sm text-[#9b95b0] mt-1">
            Jadual rasmi Malaysia daripada epgshare01 XMLTV
            {epgUpdatedAt
              ? ` · Kemas kini ${fmtTime(epgUpdatedAt)}`
              : ''}
          </p>
        </div>

        <button
          type="button"
          data-focusable="true"
          onClick={onRefresh}
          disabled={epgLoading}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#161321] hover:bg-[#1f1a2f] border border-violet-500/25 text-sm font-medium text-violet-100 transition-colors cursor-pointer disabled:opacity-60"
        >
          {epgLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          <span>{t.refreshEpg}</span>
        </button>
      </div>

      {/* Channel selector strip */}
      <div className="flex gap-2 overflow-x-auto pb-2">
        {epgChannels.map((ch) => {
          const active = ch.id === selectedChannel?.id;
          return (
            <button
              key={ch.id}
              type="button"
              data-focusable="true"
              onClick={() => setSelectedId(ch.id)}
              className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                active
                  ? 'bg-violet-600 text-white border-violet-400'
                  : 'bg-[#12101a] text-[#bbb4ce] border-violet-500/15 hover:text-white hover:border-violet-400/40'
              }`}
            >
              <span className="font-mono tabular-nums text-xs opacity-75 mr-2">{ch.number}</span>
              {ch.name}
            </button>
          );
        })}
      </div>

      {/* Loading State */}
      {epgLoading && list.length === 0 ? (
        <div className="rounded-2xl bg-[#100e17] border border-violet-500/15 p-10 flex flex-col items-center justify-center text-center">
          <Loader2 className="w-8 h-8 text-violet-400 animate-spin" />
          <p className="text-sm text-[#b0a8c5] mt-3">{t.loadingEpg}</p>
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl bg-[#100e17] border border-violet-500/15 p-10 text-center">
          <p className="text-sm text-[#b0a8c5]">{t.epgEmpty}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((prog) => {
            const isNow = prog.start <= now && prog.stop > now;
            const isPast = prog.stop <= now;
            const progress = isNow
              ? Math.min(100, Math.max(0, ((now - prog.start) / (prog.stop - prog.start)) * 100))
              : 0;
            const reminderId = `${selectedChannel.id}:${prog.start}`;
            const isReminded = reminders.some((r) => r.id === reminderId);

            return (
              <div
                key={`${prog.channelId}-${prog.start}`}
                className={`rounded-xl p-4 sm:p-5 border transition-colors ${
                  isNow
                    ? 'bg-[#171226] border-violet-400/50'
                    : isPast
                    ? 'bg-[#0d0c13] border-violet-500/10 opacity-60'
                    : 'bg-[#100e17] border-violet-500/15'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span className="font-mono tabular-nums font-semibold text-violet-300">
                        {fmtTime(prog.start)} – {fmtTime(prog.stop)}
                      </span>
                      <span aria-hidden="true" className="text-[#5c5670]">·</span>
                      <span className="text-[#9b95b0]">{prog.category}</span>
                      {isNow && (
                        <>
                          <span aria-hidden="true" className="text-[#5c5670]">·</span>
                          <span className="font-semibold text-red-400">{t.liveNow}</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-base sm:text-lg font-semibold text-white mt-1">
                      {prog.title}
                    </h3>
                    {prog.description && (
                      <p className="text-sm text-[#a8a1bd] mt-1 line-clamp-2 max-w-3xl">
                        {prog.description}
                      </p>
                    )}

                    {isNow && (
                      <div className="mt-3 h-1.5 w-full max-w-md rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-violet-500 transition-all duration-500"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isNow && selectedChannel && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => onPlayChannel(selectedChannel)}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>Tonton</span>
                      </button>
                    )}
                    {!isPast && !isNow && selectedChannel && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() =>
                          onToggleReminder({
                            id: reminderId,
                            channelId: selectedChannel.id,
                            channelName: selectedChannel.name,
                            programmeTitle: prog.title,
                            start: prog.start,
                            stop: prog.stop,
                          })
                        }
                        className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          isReminded
                            ? 'bg-violet-600/25 text-violet-200 border-violet-400/50'
                            : 'bg-white/5 text-[#d1cbe2] border-violet-500/20 hover:bg-white/10'
                        }`}
                      >
                        {isReminded ? (
                          <BellRing className="w-3.5 h-3.5 text-violet-300" />
                        ) : (
                          <Bell className="w-3.5 h-3.5" />
                        )}
                        <span>{isReminded ? t.reminded : t.remindMe}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

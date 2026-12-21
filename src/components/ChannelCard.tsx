import { Heart, Lock, Play, Radio } from 'lucide-react';
import { CATEGORY_LABELS_EN } from '../data/channels';
import type { AppLanguage, ChannelHealth, EPGProgramme, TVChannel } from '../types/tv';

interface ChannelCardProps {
  channel: TVChannel;
  language: AppLanguage;
  isActive?: boolean;
  isFavorite: boolean;
  isLocked: boolean;
  health?: ChannelHealth;
  nowPlaying?: EPGProgramme;
  onPlay: (channel: TVChannel) => void;
  onToggleFavorite: (channelId: string) => void;
}

export function ChannelCard({
  channel,
  language,
  isActive,
  isFavorite,
  isLocked,
  health,
  nowPlaying,
  onPlay,
  onToggleFavorite,
}: ChannelCardProps) {
  const categoryLabel =
    language === 'ms' ? channel.category : CATEGORY_LABELS_EN[channel.category] || channel.category;

  const isGeo = health?.status === 'geo_blocked' || (!health && channel.requiresMalaysiaIP);
  const isOffline = health?.status === 'offline';

  return (
    <div
      role="button"
      tabIndex={0}
      data-focusable="true"
      onClick={() => onPlay(channel)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPlay(channel);
        }
      }}
      className={`group relative flex flex-col rounded-xl overflow-hidden bg-[#12101a] border transition-all duration-150 cursor-pointer text-left ${
        isActive
          ? 'border-violet-400 shadow-[0_0_24px_rgba(124,58,237,0.28)]'
          : 'border-violet-500/15 hover:border-violet-400/50 hover:bg-[#171422]'
      }`}
    >
      {/* 16:9 Broadcast Identity Tile */}
      <div
        className="relative aspect-video w-full flex items-center justify-center overflow-hidden"
        style={{
          background: `linear-gradient(135deg, ${channel.accentFrom} 0%, ${channel.accentTo} 65%, #0d0b14 100%)`,
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/25" />

        {/* Channel Monogram Display */}
        <div className="relative z-10 flex flex-col items-center justify-center px-3 text-center">
          <span className="font-display font-bold text-white tracking-tight text-2xl sm:text-[26px] drop-shadow-md">
            {channel.shortCode}
          </span>
        </div>

        {/* Top-left channel number & subtle live status text */}
        <div className="absolute top-2.5 left-3 right-3 z-10 flex items-center justify-between gap-2">
          <span className="font-mono tabular-nums text-[11px] font-semibold text-white/90 bg-black/45 px-2 py-0.5 rounded">
            CH {channel.number}
          </span>
          {isLocked ? (
            <span className="flex items-center gap-1 text-[11px] font-medium text-amber-200 bg-black/60 px-2 py-0.5 rounded">
              <Lock className="w-3 h-3" />
              PIN
            </span>
          ) : isActive && !isOffline && !isGeo ? (
            <span className="flex items-center gap-1 text-[11px] font-semibold text-white bg-violet-600 px-2 py-0.5 rounded">
              <Radio className="w-3 h-3" />
              LIVE
            </span>
          ) : isOffline || isGeo ? (
            <span className="text-[11px] font-semibold text-rose-200 bg-black/70 border border-rose-500/35 px-2 py-0.5 rounded">
              Live tiada
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-emerald-300 bg-black/55 px-2 py-0.5 rounded">
              LIVE
            </span>
          )}
        </div>

        {/* Hover play affordance */}
        <div className="absolute inset-0 z-10 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-150 bg-black/25">
          <div className="w-11 h-11 rounded-full bg-violet-600/95 flex items-center justify-center text-white shadow-lg">
            <Play className="w-5 h-5 fill-white ml-0.5" />
          </div>
        </div>
      </div>

      {/* Info Footer — Zero-pill clean unboxed metadata */}
      <div className="flex items-start justify-between gap-2 p-3.5">
        <div className="min-w-0 flex-1">
          <div className="font-display text-[15px] font-semibold text-white truncate">
            {channel.name}
          </div>
          <div className="text-[12px] text-[#9b95b0] truncate mt-0.5">
            {categoryLabel} · {channel.resolution || 'HD'}
          </div>
          {nowPlaying && (
            <div className="text-[12px] text-violet-300/90 truncate mt-1">
              {nowPlaying.title}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(channel.id);
          }}
          aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          className={`p-1.5 rounded-lg transition-colors shrink-0 cursor-pointer ${
            isFavorite
              ? 'text-rose-400 hover:bg-rose-500/15'
              : 'text-[#7f7894] hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-400' : ''}`} />
        </button>
      </div>
    </div>
  );
}

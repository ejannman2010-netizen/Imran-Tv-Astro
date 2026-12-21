import Hls from 'hls.js';
import {
  AlertTriangle,
  ExternalLink,
  Heart,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CATEGORY_LABELS_EN } from '../data/channels';
import { UI_TEXT } from '../data/translations';
import type {
  AppLanguage,
  EPGProgramme,
  StreamQualityPref,
  TVChannel,
} from '../types/tv';

interface LivePlayerProps {
  channel: TVChannel;
  language: AppLanguage;
  autoplay: boolean;
  qualityPref: StreamQualityPref;
  lowBandwidthMode: boolean;
  autoReconnect: boolean;
  useServerProxy: boolean;
  isFavorite: boolean;
  nowPlaying?: EPGProgramme;
  upNext?: EPGProgramme;
  onToggleFavorite: (channelId: string) => void;
  onPrevChannel: () => void;
  onNextChannel: () => void;
  onQualityChange: (q: StreamQualityPref) => void;
  exposePlayPause?: (fn: () => void) => void;
}

interface QualityOption {
  index: number; // -1 = auto
  label: string;
  height?: number;
}

export function LivePlayer({
  channel,
  language,
  autoplay,
  qualityPref,
  lowBandwidthMode,
  autoReconnect,
  useServerProxy,
  isFavorite,
  nowPlaying,
  upNext,
  onToggleFavorite,
  onPrevChannel,
  onNextChannel,
  onQualityChange,
  exposePlayPause,
}: LivePlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const retryTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [qualityOptions, setQualityOptions] = useState<QualityOption[]>([
    { index: -1, label: 'Auto' },
  ]);
  const [selectedLevelIndex, setSelectedLevelIndex] = useState<number>(-1);
  const [activeHeight, setActiveHeight] = useState<number | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [usingBackup, setUsingBackup] = useState(false);

  const t = UI_TEXT[language];
  const candidateUrl = usingBackup && channel.backupUrl ? channel.backupUrl : channel.streamUrl;
  const isDirectHls = candidateUrl.toLowerCase().includes('.m3u8');

  const resolvedStreamUrl = (() => {
    if (!isDirectHls) return '';
    if (useServerProxy && channel.useProxy !== false) {
      const refPart = channel.referer ? `&referer=${encodeURIComponent(channel.referer)}` : '';
      return `/api/stream-proxy?url=${encodeURIComponent(candidateUrl)}${refPart}`;
    }
    return candidateUrl;
  })();

  const clearRetryTimer = () => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  };

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, []);

  useEffect(() => {
    exposePlayPause?.(togglePlayPause);
  }, [exposePlayPause, togglePlayPause]);

  // Apply quality preference to HLS instance
  const applyQualityPreference = useCallback(
    (hls: Hls, pref: StreamQualityPref, lowBw: boolean) => {
      const levels = hls.levels;
      if (!levels || levels.length === 0) return;

      if (lowBw) {
        const capIdx = levels.findIndex((l) => (l.height || 0) <= 480);
        hls.autoLevelCapping = capIdx >= 0 ? capIdx : 0;
        hls.currentLevel = capIdx >= 0 ? capIdx : 0;
        setSelectedLevelIndex(capIdx >= 0 ? capIdx : 0);
        return;
      }

      hls.autoLevelCapping = -1;
      if (pref === 'auto') {
        hls.currentLevel = -1;
        setSelectedLevelIndex(-1);
        return;
      }

      const targetHeight = Number(pref.replace('p', ''));
      let bestIdx = -1;
      let bestDiff = Infinity;
      levels.forEach((lvl, idx) => {
        if (!lvl.height) return;
        const diff = Math.abs(lvl.height - targetHeight);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = idx;
        }
      });

      if (bestIdx >= 0) {
        hls.currentLevel = bestIdx;
        setSelectedLevelIndex(bestIdx);
      } else {
        hls.currentLevel = -1;
        setSelectedLevelIndex(-1);
      }
    },
    []
  );

  // Reset backup flag when channel changes
  useEffect(() => {
    setUsingBackup(false);
    setRetryCount(0);
  }, [channel.id]);

  // Main HLS loader effect
  useEffect(() => {
    clearRetryTimer();
    setErrorMsg(null);
    setActiveHeight(null);
    setShowQualityMenu(false);
    setQualityOptions([{ index: -1, label: 'Auto' }]);

    const video = videoRef.current;
    if (!video) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (!isDirectHls) {
      setIsLoading(false);
      setIsPlaying(false);
      setErrorMsg(t.streamGeoHint);
      return;
    }

    setIsLoading(true);

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: lowBandwidthMode ? 12 : 24,
        maxMaxBufferLength: lowBandwidthMode ? 24 : 48,
        backBufferLength: 10, // light RAM footprint for TX6 4GB
        manifestLoadingMaxRetry: 2,
        levelLoadingMaxRetry: 2,
        fragLoadingMaxRetry: 3,
      });

      hlsRef.current = hls;
      hls.loadSource(resolvedStreamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        const opts: QualityOption[] = [{ index: -1, label: 'Auto' }];
        const seenHeights = new Set<number>();
        data.levels.forEach((lvl, idx) => {
          const h = lvl.height || 0;
          if (h > 0 && !seenHeights.has(h)) {
            seenHeights.add(h);
            opts.push({ index: idx, label: `${h}p`, height: h });
          }
        });
        opts.sort((a, b) => (a.index === -1 ? -1 : b.index === -1 ? 1 : (a.height || 0) - (b.height || 0)));
        setQualityOptions(opts);
        applyQualityPreference(hls, qualityPref, lowBandwidthMode);
        setIsLoading(false);
        setRetryCount(0);

        if (autoplay) {
          video.play().catch(() => {
            // Browser autoplay policy may require muted start
            video.muted = true;
            setIsMuted(true);
            video.play().catch(() => {});
          });
        }
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const lvl = hls.levels[data.level];
        if (lvl?.height) setActiveHeight(lvl.height);
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
          return;
        }
        // Automatically switch to backupUrl if available before declaring Live tiada
        if (!usingBackup && channel.backupUrl) {
          setUsingBackup(true);
          return;
        }
        setIsLoading(false);
        setErrorMsg(
          channel.requiresMalaysiaIP
            ? t.streamGeoHint
            : 'Live tiada — siaran telah tamat atau tiada isyarat langsung buat masa ini.'
        );

        if (autoReconnect && retryCount < 2) {
          retryTimerRef.current = window.setTimeout(() => {
            setRetryCount((c) => c + 1);
            setReloadNonce((n) => n + 1);
          }, 4500);
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = resolvedStreamUrl;
      const onMeta = () => {
        setIsLoading(false);
        if (autoplay) video.play().catch(() => {});
      };
      const onErr = () => {
        setIsLoading(false);
        setErrorMsg(channel.requiresMalaysiaIP ? t.streamGeoHint : t.streamUnavailable);
      };
      video.addEventListener('loadedmetadata', onMeta);
      video.addEventListener('error', onErr);
      return () => {
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('error', onErr);
      };
    } else {
      setIsLoading(false);
      setErrorMsg('HLS streaming tidak disokong pada pelayar ini.');
    }

    return () => {
      clearRetryTimer();
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.id, resolvedStreamUrl, reloadNonce]);

  // React to quality / low bandwidth updates dynamically
  useEffect(() => {
    if (hlsRef.current) {
      applyQualityPreference(hlsRef.current, qualityPref, lowBandwidthMode);
    }
  }, [qualityPref, lowBandwidthMode, applyQualityPreference]);

  // Track video play/pause/waiting/ended states
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onWaiting = () => setIsLoading(true);
    const onPlaying = () => {
      setIsLoading(false);
      setErrorMsg(null);
    };
    const onEnded = () => {
      setIsPlaying(false);
      setIsLoading(false);
      setErrorMsg('Live tiada — siaran langsung telah tamat.');
    };
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('ended', onEnded);
    return () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('ended', onEnded);
    };
  }, []);

  // Track fullscreen changes
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if browser blocks fullscreen
    }
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    const video = videoRef.current;
    if (!video) return;
    video.volume = val;
    video.muted = val === 0;
    setIsMuted(val === 0);
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const selectQuality = (opt: QualityOption) => {
    const hls = hlsRef.current;
    if (hls) {
      hls.currentLevel = opt.index;
      setSelectedLevelIndex(opt.index);
    }
    const pref: StreamQualityPref =
      opt.index === -1
        ? 'auto'
        : opt.height && opt.height <= 360
        ? '360p'
        : opt.height && opt.height <= 480
        ? '480p'
        : opt.height && opt.height <= 720
        ? '720p'
        : '1080p';
    onQualityChange(pref);
    setShowQualityMenu(false);
  };

  const categoryLabel =
    language === 'ms' ? channel.category : CATEGORY_LABELS_EN[channel.category] || channel.category;

  const formatTime = (ms: number) =>
    new Date(ms).toLocaleTimeString(language === 'ms' ? 'ms-MY' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

  return (
    <div className="space-y-4">
      {/* Main 16:9 Video Viewport */}
      <div
        ref={containerRef}
        className="relative w-full aspect-video bg-black rounded-2xl overflow-hidden border border-violet-500/25 shadow-2xl group"
      >
        <video
          ref={videoRef}
          className="w-full h-full object-contain bg-black"
          playsInline
          autoPlay={autoplay}
          onClick={togglePlayPause}
        />

        {/* Top Channel Overlay */}
        <div className="pointer-events-none absolute top-0 left-0 right-0 p-4 sm:p-5 bg-gradient-to-b from-black/85 via-black/35 to-transparent flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 bg-red-600 text-white text-[11px] font-bold tracking-wider px-2 py-0.5 rounded">
                <Radio className="w-3 h-3" />
                LIVE
              </span>
              <span className="font-mono tabular-nums text-[12px] text-violet-200">
                CH {channel.number}
              </span>
              {activeHeight && (
                <span className="font-mono tabular-nums text-[12px] text-white/80">
                  {activeHeight}p
                </span>
              )}
              {lowBandwidthMode && (
                <span className="text-[11px] text-amber-300 font-medium">Low BW</span>
              )}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight mt-1 truncate">
              {channel.name}
            </h2>
            {nowPlaying && (
              <p className="text-[13px] text-violet-200/90 truncate mt-0.5">
                {nowPlaying.title} · {formatTime(nowPlaying.start)} – {formatTime(nowPlaying.stop)}
              </p>
            )}
          </div>
        </div>

        {/* Loading Overlay */}
        {isLoading && !errorMsg && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/55">
            <Loader2 className="w-10 h-10 text-violet-400 animate-spin" />
            <span className="mt-3 text-sm font-medium text-violet-100">
              Menyambung ke siaran {channel.name}...
            </span>
          </div>
        )}

        {/* Stream Unavailable / Official Portal Fallback */}
        {errorMsg && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#09080f]/95 p-6 text-center z-20">
            <div className="w-14 h-14 rounded-2xl bg-violet-950/70 border border-violet-500/30 flex items-center justify-center text-violet-300 mb-4">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h3 className="font-display text-2xl font-bold text-white max-w-md">
              Live tiada
            </h3>
            <p className="text-xs font-mono uppercase tracking-wider text-rose-300 mt-1">
              {channel.name} · CH {channel.number}
            </p>
            <p className="text-sm text-[#b0a8c5] max-w-lg mt-2 leading-relaxed">
              {errorMsg}
            </p>
            {retryCount > 0 && isDirectHls && (
              <p className="text-xs font-mono tabular-nums text-violet-300 mt-2">
                {t.autoReconnect} ({retryCount}/2)
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {isDirectHls && (
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => {
                    setRetryCount(0);
                    setErrorMsg(null);
                    setReloadNonce((n) => n + 1);
                  }}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{t.retry}</span>
                </button>
              )}

              {channel.officialPortal && (
                <a
                  data-focusable="true"
                  href={channel.officialPortal}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 border border-violet-400/30 text-white text-sm font-medium transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{t.openOfficial}</span>
                </a>
              )}

              <button
                type="button"
                data-focusable="true"
                onClick={onNextChannel}
                className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#191624] hover:bg-[#231f33] border border-violet-500/20 text-violet-100 text-sm font-medium transition-colors cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
                <span>Saluran Seterusnya</span>
              </button>
            </div>
          </div>
        )}

        {/* Bottom Player Control Bar */}
        <div className="absolute bottom-0 left-0 right-0 px-4 py-3 sm:px-5 sm:py-4 bg-gradient-to-t from-black/92 via-black/65 to-transparent flex flex-wrap items-center justify-between gap-3 z-30">
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-focusable="true"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="p-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white transition-colors cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-white" />}
            </button>

            <button
              type="button"
              data-focusable="true"
              onClick={onPrevChannel}
              aria-label="Previous channel"
              className="p-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              data-focusable="true"
              onClick={onNextChannel}
              aria-label="Next channel"
              className="p-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 pl-2">
              <button
                type="button"
                data-focusable="true"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                className="p-2 rounded-lg text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-amber-300" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Volume"
                className="w-20 sm:w-24 accent-violet-500 cursor-pointer"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Favorite toggle */}
            <button
              type="button"
              data-focusable="true"
              onClick={() => onToggleFavorite(channel.id)}
              aria-label="Toggle favorite"
              className={`p-2.5 rounded-lg bg-white/10 hover:bg-white/20 transition-colors cursor-pointer ${
                isFavorite ? 'text-rose-400' : 'text-white'
              }`}
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-400' : ''}`} />
            </button>

            {/* Quality selector */}
            <div className="relative">
              <button
                type="button"
                data-focusable="true"
                onClick={() => setShowQualityMenu((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  {selectedLevelIndex === -1
                    ? 'Auto'
                    : qualityOptions.find((q) => q.index === selectedLevelIndex)?.label || 'Auto'}
                </span>
              </button>

              {showQualityMenu && (
                <div className="absolute right-0 bottom-12 min-w-[120px] rounded-xl bg-[#14121d] border border-violet-500/30 shadow-2xl p-1.5 z-40">
                  {qualityOptions.map((opt) => (
                    <button
                      key={`${opt.index}-${opt.label}`}
                      type="button"
                      onClick={() => selectQuality(opt)}
                      className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                        selectedLevelIndex === opt.index
                          ? 'bg-violet-600 text-white'
                          : 'text-[#d1cbe2] hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Fullscreen */}
            <button
              type="button"
              data-focusable="true"
              onClick={() => void toggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="p-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Below-player Channel Metadata & Now/Next EPG Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl bg-[#100e17] border border-violet-500/15 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">
                {channel.name}
              </h3>
              <p className="text-[13px] text-[#9b95b0] mt-0.5">
                {categoryLabel} · {channel.country} · {channel.language} · {channel.resolution || 'HD'}
              </p>
            </div>
            {channel.officialPortal && (
              <a
                href={channel.officialPortal}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {t.openOfficial}
              </a>
            )}
          </div>
          <p className="text-sm text-[#c7c0d8] mt-3 leading-relaxed">
            {language === 'ms' ? channel.description : channel.descriptionEn}
          </p>
        </div>

        <div className="rounded-xl bg-[#100e17] border border-violet-500/15 p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="text-[12px] font-medium text-violet-400">{t.liveNow}</div>
            <div className="text-sm font-semibold text-white mt-0.5 truncate">
              {nowPlaying ? nowPlaying.title : `${channel.name} Live Broadcast`}
            </div>
            {nowPlaying && (
              <div className="font-mono tabular-nums text-[12px] text-[#9b95b0] mt-0.5">
                {formatTime(nowPlaying.start)} – {formatTime(nowPlaying.stop)}
              </div>
            )}
          </div>
          {upNext && (
            <div className="pt-3 border-t border-violet-500/12">
              <div className="text-[12px] font-medium text-[#9b95b0]">{t.upNext}</div>
              <div className="text-sm text-[#e4dff2] mt-0.5 truncate">{upNext.title}</div>
              <div className="font-mono tabular-nums text-[12px] text-[#7f7894] mt-0.5">
                {formatTime(upNext.start)} – {formatTime(upNext.stop)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

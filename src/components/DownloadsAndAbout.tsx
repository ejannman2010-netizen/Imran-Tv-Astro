import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  ListVideo,
  Maximize2,
  MonitorPlay,
  Smartphone,
  Tv,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface DownloadsAndAboutProps {
  totalChannels: number;
  onlineCount: number;
}

export function DownloadsAndAbout({ totalChannels, onlineCount }: DownloadsAndAboutProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [appUrl, setAppUrl] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch('/api/app-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { appUrl?: string } | null) => {
        if (d?.appUrl && d.appUrl.startsWith('https://')) {
          setAppUrl(d.appUrl);
        }
      })
      .catch(() => {});
  }, []);

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback copy unavailable
    }
  };

  const enterTvFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-8 tv-view-enter max-w-5xl">
      {/* Brand Hero */}
      <div className="relative rounded-2xl overflow-hidden border border-violet-500/20">
        <img
          src="/src/assets/images/tv_banner_promo_1797860992569.jpg"
          alt="IMRAN TV ASTRO living room showcase"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#07070a]/95 via-[#07070a]/82 to-[#07070a]/45" />
        <div className="relative z-10 p-6 sm:p-10 max-w-2xl">
          <div className="text-xs font-medium tracking-[0.2em] text-violet-300">
            Platform TV Digital Rasmi
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight mt-2">
            IMRAN TV ASTRO
          </h1>
          <p className="text-sm sm:text-base text-[#cbc4de] mt-2 leading-relaxed">
            Your Entertainment, Anytime, Anywhere. Pasang terus sebagai aplikasi sebenar pada
            semua peranti Android 9 dan ke atas (telefon, tablet &amp; Android TV Box TX6), atau PC dalam mod skrin penuh.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-violet-200">
            <span>{totalChannels} saluran</span>
            <span aria-hidden="true" className="text-violet-500">·</span>
            <span>{onlineCount} LIVE aktif</span>
            <span aria-hidden="true" className="text-violet-500">·</span>
            <span>Android 9+ &amp; PWA</span>
          </div>
        </div>
      </div>

      {/* SECTION 1: PASANG SEBAGAI APLIKASI SEBENAR (BUKAN FAIL KOD) */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-xl font-bold text-white">
            Pasang &amp; Guna Sebagai Aplikasi Sebenar
          </h2>
          <p className="text-sm text-[#9b95b0] mt-0.5">
            Pilih cara di bawah untuk terus pasang aplikasi IMRAN TV ASTRO (ikon pada skrin utama) atau jana fail <strong className="text-violet-200">.APK</strong> sebenar.
          </p>
        </div>

        {/* Live App URL Bar */}
        <div className="rounded-xl bg-[#110f1a] border border-violet-500/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-violet-300 font-medium">Pautan Rasmi Aplikasi (HTTPS)</div>
            <div className="font-mono text-xs sm:text-sm text-white truncate mt-0.5">{appUrl}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-focusable="true"
              onClick={() => void copyUrl()}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium cursor-pointer transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Disalin!' : 'Salin Pautan'}</span>
            </button>
            <a
              data-focusable="true"
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-violet-400/30 text-white text-xs font-medium transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka App Penuh</span>
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Option A: Direct Install PWA App */}
          <div className="rounded-xl bg-[#141022] border border-violet-400/35 p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-violet-600/25 border border-violet-400/40 flex items-center justify-center text-violet-200 shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  1. Pasang Terus (Tanpa Download APK)
                </h3>
                <p className="text-xs text-[#c1bad4] mt-1 leading-relaxed">
                  {isInstalled
                    ? 'Aplikasi sudah dipasang dalam mod standalone pada peranti ini.'
                    : isInstallable
                    ? 'Peranti anda menyokong pemasangan 1-klik terus ke skrin utama.'
                    : isIOS
                    ? 'Pada iPhone/iPad: tekan Share → Add to Home Screen.'
                    : 'Tekan "Buka App Penuh" di atas dalam Chrome / TV Browser TX6, kemudian tekan menu (⋮) → Install app / Add to Home screen.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {isInstallable && !isInstalled && (
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => void install()}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Pasang App Sekarang</span>
                </button>
              )}
              <button
                type="button"
                data-focusable="true"
                onClick={() => void enterTvFullscreen()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1d1730] hover:bg-[#271f40] border border-violet-400/35 text-violet-100 text-sm font-medium cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
                <span>Mod Skrin Penuh TV</span>
              </button>
            </div>
          </div>

          {/* Option B: Generate REAL Signed APK via PWABuilder */}
          <div className="rounded-xl bg-[#141022] border border-violet-400/35 p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-violet-600/25 border border-violet-400/40 flex items-center justify-center text-violet-200 shrink-0">
                <Tv className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  2. Jana Fail .APK Sebenar (Android 9+)
                </h3>
                <p className="text-xs text-[#c1bad4] mt-1 leading-relaxed">
                  Gunakan <strong>PWABuilder</strong> rasmi (percuma, tanpa coding): Salin pautan app di atas → tampal dalam PWABuilder → tekan <strong>Package for stores → Android</strong> untuk muat turun fail <strong>.apk</strong> sebenar untuk semua peranti Android 9+ (telefon, tablet &amp; TV Box TX6).
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                data-focusable="true"
                onClick={() => void copyUrl()}
                className="px-3.5 py-2.5 rounded-lg bg-[#1d1730] hover:bg-[#271f40] border border-violet-400/30 text-violet-100 text-xs font-medium cursor-pointer"
              >
                {copied ? 'Disalin!' : 'Salin URL'}
              </button>
              <a
                data-focusable="true"
                href="https://www.pwabuilder.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Buka PWABuilder (Jana APK)</span>
              </a>
            </div>
          </div>
        </div>

        {/* Option C: M3U Playlist for real Android TV Player Apps */}
        <div className="rounded-xl bg-[#110f1a] border border-violet-500/20 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-violet-600/20 border border-violet-400/30 flex items-center justify-center text-violet-300 shrink-0">
              <ListVideo className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                3. Muat Turun Senarai Saluran (.M3U) untuk App TV Box
              </h3>
              <p className="text-xs text-[#a8a1bd] mt-1 leading-relaxed">
                Import terus ke dalam aplikasi TV sebenar pada TX6 seperti <strong>TiviMate, Kodi, IPTV Smarters</strong> atau <strong>VLC</strong>.
              </p>
            </div>
          </div>
          <a
            data-focusable="true"
            href="/api/downloads/m3u"
            download="IMRAN-TV-ASTRO-Channels.m3u"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1a1628] hover:bg-[#241f36] border border-violet-500/30 text-violet-100 text-sm font-medium whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Muat Turun .M3U</span>
          </a>
        </div>
      </section>

      {/* Honest explanation */}
      <div className="rounded-xl bg-[#151120] border border-amber-500/25 p-4 text-xs text-[#d6cfe8] leading-relaxed">
        <strong className="text-amber-300">Mengapa tiada fail .APK terus dari pelayan ini?</strong> Pelayan web ini tidak mempunyai enjin Android SDK / Gradle untuk mengkompilasi dan menandatangani fail binari <code className="font-mono">.apk</code>. Oleh itu, cara paling cepat untuk dapat <strong>aplikasi sebenar</strong> tanpa coding ialah <strong>Pasang Terus (PWA)</strong> atau guna <strong>PWABuilder</strong> (pautan di atas) yang menukar pautan aplikasi ini menjadi fail <code className="font-mono">.apk</code> sebenar secara percuma.
      </div>

      {/* SECTION 2: Secondary Developer Downloads (Clearly labeled as Source / Project Files) */}
      <section className="space-y-3 pt-2 border-t border-violet-500/12">
        <div>
          <h2 className="font-display text-base font-semibold text-[#c7c0d8]">
            Untuk Pembangun Sahaja — Fail Projek &amp; Kod Sumber (ZIP)
          </h2>
          <p className="text-xs text-[#8f89a3] mt-0.5">
            Fail di bawah ialah fail kod sumber/projek untuk dibuka dalam Android Studio atau GitHub, bukan fail APK sedia pasang.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <a
            data-focusable="true"
            href="/api/downloads/android-zip"
            download="IMRAN-TV-ASTRO-AndroidStudio-Project.zip"
            className="flex items-center gap-3 p-3.5 rounded-xl bg-[#0e0c16] hover:bg-[#161322] border border-violet-500/15 text-xs text-[#d1cbe2] transition-colors"
          >
            <FileArchive className="w-4 h-4 text-violet-300 shrink-0" />
            <div className="min-w-0">
              <div className="font-medium text-white truncate">Projek Android Studio (.zip)</div>
              <div className="text-[#8f89a3] truncate">Kotlin + GitHub Actions</div>
            </div>
          </a>

          <a
            data-focusable="true"
            href="/api/downloads/pwa-zip"
            download="IMRAN-TV-ASTRO-PWA-WebFiles.zip"
            className="flex items-center gap-3 p-3.5 rounded-xl bg-[#0e0c16] hover:bg-[#161322] border border-violet-500/15 text-xs text-[#d1cbe2] transition-colors"
          >
            <FileArchive className="w-4 h-4 text-violet-300 shrink-0" />
            <div className="min-w-0">
              <div className="font-medium text-white truncate">Fail Web PWA (.zip)</div>
              <div className="text-[#8f89a3] truncate">Untuk hosting sendiri</div>
            </div>
          </a>

          <a
            data-focusable="true"
            href="/api/downloads/source-zip"
            download="IMRAN-TV-ASTRO-SourceCode.zip"
            className="flex items-center gap-3 p-3.5 rounded-xl bg-[#0e0c16] hover:bg-[#161322] border border-violet-500/15 text-xs text-[#d1cbe2] transition-colors"
          >
            <FileCode2 className="w-4 h-4 text-violet-300 shrink-0" />
            <div className="min-w-0">
              <div className="font-medium text-white truncate">Kod Sumber Penuh (.zip)</div>
              <div className="text-[#8f89a3] truncate">React + Express + EPG</div>
            </div>
          </a>
        </div>
      </section>

      {/* Short TX6 Guide */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl bg-[#100e17] border border-violet-500/15 p-5 space-y-2">
          <div className="flex items-center gap-2 text-violet-300 font-display font-semibold text-sm">
            <MonitorPlay className="w-4 h-4" />
            <span>Cara Pasang pada Semua Peranti Android 9+</span>
          </div>
          <ol className="text-xs text-[#c1bad4] space-y-1.5 list-decimal list-inside leading-relaxed">
            <li>Tekan <strong>Salin Pautan</strong> di atas dan buka di Chrome pada telefon, tablet atau TV Box TX6.</li>
            <li>Tekan menu (⋮) → <strong>Install app</strong> atau <strong>Add to Home screen</strong>.</li>
            <li>Ikon <strong>IMRAN TV ASTRO</strong> akan muncul — auto-putar di telefon &amp; mod Landscape penuh di TV!</li>
          </ol>
        </div>

        <div className="rounded-xl bg-[#100e17] border border-violet-500/15 p-5 space-y-2">
          <div className="flex items-center gap-2 text-violet-300 font-display font-semibold text-sm">
            <Tv className="w-4 h-4" />
            <span>Cara Dapat Fail .APK Sebenar (PWABuilder)</span>
          </div>
          <ol className="text-xs text-[#c1bad4] space-y-1.5 list-decimal list-inside leading-relaxed">
            <li>Tekan <strong>Salin URL</strong> di atas, kemudian klik <strong>Buka PWABuilder</strong>.</li>
            <li>Tampal URL → tekan <strong>Start</strong> → pilih <strong>Package for stores → Android → Generate</strong>.</li>
            <li>Muat turun fail <strong>.zip</strong> yang mengandungi <strong>.apk sebenar</strong> &amp; pasang melalui File Manager pada telefon, tablet atau TX6.</li>
          </ol>
        </div>
      </div>
    </div>
  );
}

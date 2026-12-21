import { Download, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  label: string;
}

export function PWAInstallButton({ label }: Props) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        data-focusable="true"
        onClick={() => void install()}
        className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4" />
        <span>{label}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-focusable="true"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-violet-950/60 hover:bg-violet-900/70 text-violet-200 border border-violet-500/30 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Smartphone className="w-4 h-4" />
          <span>{label}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm rounded-xl bg-[#14121d] border border-violet-500/25 p-6 text-violet-50">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-lg font-semibold">Pasang pada iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-violet-300 hover:text-white cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-[#c7c0d8] leading-relaxed">
                1. Tekan butang <strong>Share</strong> pada bar bawah Safari.<br />
                2. Skrol dan pilih <strong>Add to Home Screen</strong>.<br />
                3. Aplikasi <strong>IMRAN TV ASTRO</strong> akan muncul pada skrin utama anda.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

import { Lock, X } from 'lucide-react';
import { useState } from 'react';

interface ParentalPinModalProps {
  title: string;
  subtitle?: string;
  expectedPin: string | null; // null when creating a new PIN
  wrongPinMessage: string;
  onSuccess: (pin: string) => void;
  onClose: () => void;
}

export function ParentalPinModal({
  title,
  subtitle,
  expectedPin,
  wrongPinMessage,
  onSuccess,
  onClose,
}: ParentalPinModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.length !== 4 || !/^\d{4}$/.test(pin)) {
      setError('Sila masukkan 4 digit nombor (0–9).');
      return;
    }
    if (expectedPin !== null && pin !== expectedPin) {
      setError(wrongPinMessage);
      setPin('');
      return;
    }
    onSuccess(pin);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#12101a] border border-violet-500/30 p-6 shadow-2xl text-white">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-violet-600/20 border border-violet-400/30 flex items-center justify-center text-violet-300">
              <Lock className="w-4 h-4" />
            </div>
            <h3 className="font-display text-lg font-bold">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#9b95b0] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {subtitle && <p className="text-xs text-[#9b95b0] mb-4">{subtitle}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            autoFocus
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
              setError(null);
            }}
            placeholder="••••"
            className="w-full text-center tracking-[0.75em] font-mono text-2xl py-3 rounded-xl bg-[#0b0a11] border border-violet-500/30 text-white focus:outline-none focus:border-violet-400"
          />

          {error && <p className="text-xs text-rose-400 text-center">{error}</p>}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-sm text-[#c7c0d8] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white cursor-pointer"
            >
              Sahkan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

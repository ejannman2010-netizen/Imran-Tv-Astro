import { Loader2, Plus, Upload, X } from 'lucide-react';
import { useState } from 'react';
import { CHANNEL_CATEGORIES } from '../data/channels';
import type { ChannelCategory, TVChannel } from '../types/tv';

interface ChannelManagerModalProps {
  onClose: () => void;
  onAddChannels: (channels: TVChannel[]) => void;
}

const ACCENTS: Array<[string, string]> = [
  ['#4c1d95', '#6d28d9'],
  ['#1e3a8a', '#312e81'],
  ['#065f46', '#047857'],
  ['#7c2d12', '#b45309'],
  ['#831843', '#be185d'],
];

export function ChannelManagerModal({ onClose, onAddChannels }: ChannelManagerModalProps) {
  const [mode, setMode] = useState<'single' | 'm3u'>('single');
  const [name, setName] = useState('');
  const [number, setNumber] = useState('901');
  const [category, setCategory] = useState<ChannelCategory>('Nasional');
  const [streamUrl, setStreamUrl] = useState('');
  const [referer, setReferer] = useState('');
  const [officialPortal, setOfficialPortal] = useState('');

  const [m3uUrl, setM3uUrl] = useState('');
  const [m3uText, setM3uText] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleAddSingle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !streamUrl.trim()) {
      setFeedback('Sila masukkan nama saluran dan pautan siaran HLS (.m3u8).');
      return;
    }
    const accent = ACCENTS[Math.floor(Math.random() * ACCENTS.length)];
    const cleanCode = name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'TV';

    onAddChannels([
      {
        id: `custom-${Date.now()}`,
        number: number.trim() || '901',
        name: name.trim(),
        shortCode: cleanCode,
        category,
        country: 'MY',
        language: 'BM / EN',
        streamUrl: streamUrl.trim(),
        referer: referer.trim() || undefined,
        officialPortal: officialPortal.trim() || undefined,
        description: `Saluran tersuai ditambah oleh pengguna (${category}).`,
        descriptionEn: `Custom user-added live channel (${category}).`,
        useProxy: true,
        accentFrom: accent[0],
        accentTo: accent[1],
        resolution: 'HLS Live',
        isCustom: true,
      },
    ]);
    onClose();
  };

  const handleImportM3U = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!m3uUrl.trim() && !m3uText.trim()) {
      setFeedback('Masukkan URL senarai main M3U atau tampal teks M3U.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/channels/import-m3u', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: m3uUrl.trim() || undefined,
          content: m3uText.trim() || undefined,
        }),
      });
      const json = (await resp.json()) as {
        error?: string;
        channels?: Array<{
          name: string;
          streamUrl: string;
          referer?: string;
          group?: string;
        }>;
      };
      if (!resp.ok || !json.channels || json.channels.length === 0) {
        setFeedback(json.error || 'Tiada pautan saluran sah ditemui dalam senarai M3U.');
        setBusy(false);
        return;
      }

      const mapped: TVChannel[] = json.channels.map((ch, idx) => {
        const accent = ACCENTS[idx % ACCENTS.length];
        const shortCode =
          ch.name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'CH';
        return {
          id: `m3u-${Date.now()}-${idx}`,
          number: String(910 + idx),
          name: ch.name,
          shortCode,
          category: 'Antarabangsa',
          country: 'M3U',
          language: 'Live',
          streamUrl: ch.streamUrl,
          referer: ch.referer,
          description: `Diimport dari senarai main M3U (${ch.group || 'Live TV'}).`,
          descriptionEn: `Imported from M3U playlist (${ch.group || 'Live TV'}).`,
          useProxy: true,
          accentFrom: accent[0],
          accentTo: accent[1],
          resolution: 'HLS Live',
          isCustom: true,
        };
      });

      onAddChannels(mapped);
      onClose();
    } catch {
      setFeedback('Gagal menyambung ke pelayan import M3U.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-xl rounded-2xl bg-[#12101a] border border-violet-500/30 p-6 shadow-2xl text-white">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl font-bold">Pengurus Saluran LIVE</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#9b95b0] hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex gap-1 p-1 rounded-lg bg-[#0b0a11] border border-violet-500/15 mb-5">
          <button
            type="button"
            onClick={() => { setMode('single'); setFeedback(null); }}
            className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'single' ? 'bg-violet-600 text-white' : 'text-[#9b95b0] hover:text-white'
            }`}
          >
            Tambah Satu Saluran
          </button>
          <button
            type="button"
            onClick={() => { setMode('m3u'); setFeedback(null); }}
            className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'm3u' ? 'bg-violet-600 text-white' : 'text-[#9b95b0] hover:text-white'
            }`}
          >
            Import Senarai M3U
          </button>
        </div>

        {mode === 'single' ? (
          <form onSubmit={handleAddSingle} className="space-y-3.5">
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs text-[#9b95b0] mb-1">Nama Saluran</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: TV AlHijrah HD"
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0a11] border border-violet-500/25 text-sm text-white focus:outline-none focus:border-violet-400"
                />
              </div>
              <div>
                <label className="block text-xs text-[#9b95b0] mb-1">Nombor</label>
                <input
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  placeholder="901"
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0a11] border border-violet-500/25 text-sm font-mono text-white focus:outline-none focus:border-violet-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#9b95b0] mb-1">Kategori</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ChannelCategory)}
                className="w-full px-3 py-2 rounded-lg bg-[#0b0a11] border border-violet-500/25 text-sm text-white focus:outline-none focus:border-violet-400"
              >
                {CHANNEL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#9b95b0] mb-1">Pautan Siaran Rasmi HLS (.m3u8)</label>
              <input
                value={streamUrl}
                onChange={(e) => setStreamUrl(e.target.value)}
                placeholder="https://.../playlist.m3u8"
                className="w-full px-3 py-2 rounded-lg bg-[#0b0a11] border border-violet-500/25 text-sm font-mono text-white focus:outline-none focus:border-violet-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#9b95b0] mb-1">HTTP Referer (Pilihan)</label>
                <input
                  value={referer}
                  onChange={(e) => setReferer(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0a11] border border-violet-500/25 text-sm font-mono text-white focus:outline-none focus:border-violet-400"
                />
              </div>
              <div>
                <label className="block text-xs text-[#9b95b0] mb-1">Portal Rasmi (Pilihan)</label>
                <input
                  value={officialPortal}
                  onChange={(e) => setOfficialPortal(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg bg-[#0b0a11] border border-violet-500/25 text-sm font-mono text-white focus:outline-none focus:border-violet-400"
                />
              </div>
            </div>

            {feedback && <p className="text-xs text-amber-300">{feedback}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm text-[#c7c0d8] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Simpan Saluran
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleImportM3U(e)} className="space-y-3.5">
            <div>
              <label className="block text-xs text-[#9b95b0] mb-1">URL Senarai Main M3U / M3U8</label>
              <input
                value={m3uUrl}
                onChange={(e) => setM3uUrl(e.target.value)}
                placeholder="https://iptv-org.github.io/iptv/countries/my.m3u"
                className="w-full px-3 py-2 rounded-lg bg-[#0b0a11] border border-violet-500/25 text-sm font-mono text-white focus:outline-none focus:border-violet-400"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9b95b0] mb-1">Atau tampal kandungan M3U</label>
              <textarea
                rows={4}
                value={m3uText}
                onChange={(e) => setM3uText(e.target.value)}
                placeholder={'#EXTM3U\n#EXTINF:-1,Nama Saluran\nhttps://.../playlist.m3u8'}
                className="w-full px-3 py-2 rounded-lg bg-[#0b0a11] border border-violet-500/25 text-xs font-mono text-white focus:outline-none focus:border-violet-400"
              />
            </div>

            {feedback && <p className="text-xs text-amber-300">{feedback}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm text-[#c7c0d8] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                Import M3U
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

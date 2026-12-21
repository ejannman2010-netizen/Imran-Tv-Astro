import { ZipArchive } from 'archiver';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { DEFAULT_CHANNELS } from './src/data/channels.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '2mb' }));

// Security helper: block SSRF against localhost / private networks
function isSafeExternalUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 9; TX6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// In-memory EPG cache (2 hours TTL)
interface EPGItem {
  channelId: string;
  title: string;
  description: string;
  category: string;
  start: number;
  stop: number;
  icon?: string;
}

let epgCache: { fetchedAt: number; data: Record<string, EPGItem[]> } | null = null;
const EPG_TTL_MS = 2 * 60 * 60 * 1000;
const EPG_SOURCE_URL = 'https://epgshare01.online/epgshare01/epg_ripper_MY1.xml.gz';

function parseXmltvTime(raw: string): number {
  // Format: 20261220160000 +0000
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\s*([+-]\d{4})?/);
  if (!m) return Date.now();
  const [, y, mo, d, h, mi, s, tz] = m;
  const isoTz = tz ? `${tz.slice(0, 3)}:${tz.slice(3)}` : 'Z';
  const parsed = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}${isoTz}`);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function fetchRealEPG(): Promise<Record<string, EPGItem[]>> {
  if (epgCache && Date.now() - epgCache.fetchedAt < EPG_TTL_MS) {
    return epgCache.data;
  }

  const wantedIds = new Set(
    DEFAULT_CHANNELS.map((c) => c.epgId).filter((id): id is string => Boolean(id))
  );

  const response = await fetch(EPG_SOURCE_URL, {
    headers: { 'User-Agent': DEFAULT_USER_AGENT },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`EPG upstream returned HTTP ${response.status}`);
  }

  const gzBuffer = Buffer.from(await response.arrayBuffer());
  const xmlText = zlib.gunzipSync(gzBuffer).toString('utf8');

  const result: Record<string, EPGItem[]> = {};
  const now = Date.now();
  const windowStart = now - 3 * 60 * 60 * 1000;
  const windowEnd = now + 24 * 60 * 60 * 1000;

  const progRegex = /<programme\s+start="([^"]+)"\s+stop="([^"]+)"\s+channel="([^"]+)"[^>]*>([\s\S]*?)<\/programme>/g;
  let match: RegExpExecArray | null;

  while ((match = progRegex.exec(xmlText)) !== null) {
    const [, startRaw, stopRaw, channelId, body] = match;
    if (!wantedIds.has(channelId)) continue;

    const start = parseXmltvTime(startRaw);
    const stop = parseXmltvTime(stopRaw);
    if (stop < windowStart || start > windowEnd) continue;

    const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/);
    const descMatch = body.match(/<desc[^>]*>([\s\S]*?)<\/desc>/);
    const catMatch = body.match(/<category[^>]*>([\s\S]*?)<\/category>/);
    const iconMatch = body.match(/<icon\s+src="([^"]+)"/);

    if (!result[channelId]) result[channelId] = [];
    result[channelId].push({
      channelId,
      title: decodeXmlEntities((titleMatch?.[1] || '').trim()),
      description: decodeXmlEntities((descMatch?.[1] || '').trim()),
      category: decodeXmlEntities((catMatch?.[1] || 'Program').trim()),
      start,
      stop,
      icon: iconMatch?.[1],
    });
  }

  for (const key of Object.keys(result)) {
    result[key].sort((a, b) => a.start - b.start);
  }

  epgCache = { fetchedAt: Date.now(), data: result };
  return result;
}

// 1. Live HLS Stream Connector Proxy (rewrites playlists so adaptive quality & segments work cleanly)
app.get('/api/stream-proxy', async (req: Request, res: Response) => {
  const targetRaw = String(req.query.url || '');
  const refererRaw = String(req.query.referer || '');

  const parsedTarget = isSafeExternalUrl(targetRaw);
  if (!parsedTarget) {
    res.status(400).json({ error: 'Invalid or blocked stream URL' });
    return;
  }

  const headers: Record<string, string> = {
    'User-Agent': DEFAULT_USER_AGENT,
    Accept: '*/*',
  };

  if (refererRaw && isSafeExternalUrl(refererRaw)) {
    headers['Referer'] = refererRaw;
    try {
      headers['Origin'] = new URL(refererRaw).origin;
    } catch {
      // ignore invalid origin
    }
  } else if (parsedTarget.hostname.includes('d25tgymtnqzu8s.cloudfront.net')) {
    headers['Referer'] = 'https://rtm-player.glueapi.io/';
    headers['Origin'] = 'https://rtm-player.glueapi.io';
  }

  if (req.headers.range) {
    headers['Range'] = String(req.headers.range);
  }

  try {
    const upstream = await fetch(parsedTarget.toString(), {
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(12000),
    });

    if (!upstream.ok) {
      res.status(upstream.status).json({
        error: `Upstream returned HTTP ${upstream.status}`,
        url: parsedTarget.toString(),
      });
      return;
    }

    const contentType = upstream.headers.get('content-type') || '';
    const isManifest =
      parsedTarget.pathname.toLowerCase().includes('.m3u8') ||
      contentType.includes('mpegurl') ||
      contentType.includes('vnd.apple.mpegurl');

    if (isManifest) {
      const text = await upstream.text();
      if (!text.trim().startsWith('#EXTM3U')) {
        res.status(502).json({ error: 'Upstream did not return a valid HLS (#EXTM3U) manifest' });
        return;
      }

      const baseUrl = upstream.url || parsedTarget.toString();
      const refQuery = refererRaw ? `&referer=${encodeURIComponent(refererRaw)}` : '';

      const rewritten = text
        .split(/\r?\n/)
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed) return line;
          if (trimmed.startsWith('#')) {
            // Rewrite URI="..." inside tags like #EXT-X-KEY or #EXT-X-MEDIA
            return line.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
              try {
                const abs = new URL(uri, baseUrl).toString();
                return `URI="/api/stream-proxy?url=${encodeURIComponent(abs)}${refQuery}"`;
              } catch {
                return `URI="${uri}"`;
              }
            });
          }
          try {
            const abs = new URL(trimmed, baseUrl).toString();
            return `/api/stream-proxy?url=${encodeURIComponent(abs)}${refQuery}`;
          } catch {
            return line;
          }
        })
        .join('\n');

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.send(rewritten);
      return;
    }

    // Binary TS / AAC / MP4 segment passthrough
    res.status(upstream.status);
    res.setHeader('Content-Type', contentType || 'video/mp2t');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=10');

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    const acceptRanges = upstream.headers.get('accept-ranges');
    if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);

    if (!upstream.body) {
      res.end();
      return;
    }

    const reader = upstream.body.getReader();
    const pump = async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!res.writableEnded) {
            res.write(Buffer.from(value));
          } else {
            await reader.cancel();
            break;
          }
        }
      } catch {
        // client aborted segment mid-stream
      } finally {
        if (!res.writableEnded) res.end();
      }
    };
    req.on('close', () => {
      reader.cancel().catch(() => {});
    });
    await pump();
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to connect to stream',
    });
  }
});

// 2. Real Live EPG endpoint (Malaysia XMLTV)
app.get('/api/epg', async (_req: Request, res: Response) => {
  try {
    const data = await fetchRealEPG();
    res.json({
      source: EPG_SOURCE_URL,
      updatedAt: epgCache?.fetchedAt || Date.now(),
      channels: data,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to load EPG data',
      channels: {},
    });
  }
});

// 3. Deep Live Stream Health Check (verifies master AND sub-playlist return valid #EXTM3U)
let healthCache: { checkedAt: number; results: Record<string, { status: string; httpStatus?: number; isHls?: boolean; checkedAt: number }> } | null = null;

async function probeHlsUrl(streamUrl: string, referer?: string): Promise<{ ok: boolean; status: number; isHls: boolean }> {
  const headers: Record<string, string> = { 'User-Agent': DEFAULT_USER_AGENT };
  if (referer) headers['Referer'] = referer;

  const resp = await fetch(streamUrl, {
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) {
    return { ok: false, status: resp.status, isHls: false };
  }
  const text = await resp.text();
  if (!text.trim().startsWith('#EXTM3U')) {
    return { ok: false, status: resp.status, isHls: false };
  }

  // If this is a master playlist containing variant playlists, verify the first sub-playlist too
  if (text.includes('#EXT-X-STREAM-INF')) {
    const baseUrl = resp.url || streamUrl;
    const firstVariant = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'));

    if (firstVariant) {
      const subUrl = new URL(firstVariant, baseUrl).toString();
      const subResp = await fetch(subUrl, {
        headers,
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
      });
      if (!subResp.ok) {
        return { ok: false, status: subResp.status, isHls: false };
      }
      const subText = (await subResp.text()).slice(0, 64);
      const subOk = subText.trim().startsWith('#EXTM3U');
      return { ok: subOk, status: subResp.status, isHls: subOk };
    }
  }

  return { ok: true, status: resp.status, isHls: true };
}

app.get('/api/channels/health', async (req: Request, res: Response) => {
  const force = req.query.force === '1';
  if (!force && healthCache && Date.now() - healthCache.checkedAt < 3 * 60 * 1000) {
    res.json(healthCache);
    return;
  }

  const results: Record<string, { status: string; httpStatus?: number; isHls?: boolean; checkedAt: number }> = {};

  await Promise.all(
    DEFAULT_CHANNELS.map(async (ch) => {
      if (!ch.streamUrl.toLowerCase().includes('.m3u8')) {
        results[ch.id] = { status: 'offline', isHls: false, checkedAt: Date.now() };
        return;
      }
      try {
        let probe = await probeHlsUrl(ch.streamUrl, ch.referer);
        if (!probe.ok && ch.backupUrl) {
          probe = await probeHlsUrl(ch.backupUrl, ch.referer);
        }
        if (probe.ok && probe.isHls) {
          results[ch.id] = { status: 'online', httpStatus: probe.status, isHls: true, checkedAt: Date.now() };
        } else if (ch.requiresMalaysiaIP || probe.status === 400 || probe.status === 403) {
          results[ch.id] = { status: 'geo_blocked', httpStatus: probe.status, isHls: false, checkedAt: Date.now() };
        } else {
          results[ch.id] = { status: 'offline', httpStatus: probe.status, isHls: false, checkedAt: Date.now() };
        }
      } catch {
        results[ch.id] = {
          status: ch.requiresMalaysiaIP ? 'geo_blocked' : 'offline',
          isHls: false,
          checkedAt: Date.now(),
        };
      }
    })
  );

  healthCache = { checkedAt: Date.now(), results };
  res.json(healthCache);
});

// 4. Parse & import M3U playlist (text or remote URL)
app.post('/api/channels/import-m3u', async (req: Request, res: Response) => {
  try {
    const { url, content } = req.body as { url?: string; content?: string };
    let text = content || '';

    if (!text && url) {
      const safe = isSafeExternalUrl(url);
      if (!safe) {
        res.status(400).json({ error: 'Invalid or blocked playlist URL' });
        return;
      }
      const resp = await fetch(safe.toString(), {
        headers: { 'User-Agent': DEFAULT_USER_AGENT },
        signal: AbortSignal.timeout(10000),
      });
      if (!resp.ok) {
        res.status(502).json({ error: `Failed to fetch M3U (HTTP ${resp.status})` });
        return;
      }
      text = await resp.text();
    }

    const lines = text.split(/\r?\n/);
    const imported: Array<{
      name: string;
      streamUrl: string;
      logoUrl?: string;
      referer?: string;
      group?: string;
    }> = [];

    let pendingName = '';
    let pendingLogo: string | undefined;
    let pendingGroup: string | undefined;
    let pendingReferer: string | undefined;

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('#EXTINF:')) {
        const comma = line.lastIndexOf(',');
        pendingName = comma >= 0 ? line.slice(comma + 1).trim() : 'Saluran Baharu';
        const logoM = line.match(/tvg-logo="([^"]+)"/i);
        const groupM = line.match(/group-title="([^"]+)"/i);
        pendingLogo = logoM?.[1];
        pendingGroup = groupM?.[1];
        pendingReferer = undefined;
      } else if (line.startsWith('#EXTVLCOPT:http-referrer=')) {
        pendingReferer = line.replace('#EXTVLCOPT:http-referrer=', '').trim();
      } else if (!line.startsWith('#') && /^https?:\/\//i.test(line)) {
        const cleanUrl = line.split('|')[0].trim();
        imported.push({
          name: pendingName || 'Saluran Live',
          streamUrl: cleanUrl,
          logoUrl: pendingLogo,
          group: pendingGroup,
          referer: pendingReferer,
        });
        pendingName = '';
        pendingLogo = undefined;
        pendingGroup = undefined;
        pendingReferer = undefined;
      }
    }

    res.json({ count: imported.length, channels: imported.slice(0, 100) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to parse M3U' });
  }
});

// 5. Download M3U playlist file
app.get('/api/downloads/m3u', (_req: Request, res: Response) => {
  const lines = [
    '#EXTM3U x-tvg-url="https://epgshare01.online/epgshare01/epg_ripper_MY1.xml.gz"',
    '# IMRAN TV ASTRO - Your Entertainment, Anytime, Anywhere',
  ];

  for (const ch of DEFAULT_CHANNELS) {
    if (!ch.streamUrl.toLowerCase().includes('.m3u8')) continue;
    const attrs = [
      `tvg-id="${ch.epgId || ch.id}"`,
      `tvg-chno="${ch.number}"`,
      `group-title="${ch.category}"`,
    ].join(' ');
    lines.push(`#EXTINF:-1 ${attrs},${ch.name}`);
    if (ch.referer) lines.push(`#EXTVLCOPT:http-referrer=${ch.referer}`);
    lines.push(ch.streamUrl);
  }

  res.setHeader('Content-Type', 'audio/x-mpegurl; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="IMRAN-TV-ASTRO-Channels.m3u"');
  res.send(lines.join('\n') + '\n');
});

// 6. Real Download: Android Studio Project + GitHub APK Workflow ZIP (single source of truth from disk)
app.get('/api/downloads/android-zip', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="IMRAN-TV-ASTRO-AndroidTV-TX6.zip"');

  const archive = new ZipArchive({ zlib: { level: 9 } });
  archive.on('error', (err: Error) => {
    if (!res.headersSent) res.status(500).json({ error: err.message });
  });
  archive.pipe(res);

  const root = 'IMRAN-TV-ASTRO-AndroidTV-TX6';
  const androidDir = path.resolve(__dirname, 'android-tv');
  const workflowFile = path.resolve(__dirname, '.github/workflows/build-apk.yml');
  const guideFile = path.resolve(__dirname, 'GITHUB_APK_GUIDE.md');

  if (fs.existsSync(androidDir)) {
    archive.directory(androidDir, `${root}/android-tv`);
  }
  if (fs.existsSync(workflowFile)) {
    archive.file(workflowFile, { name: `${root}/.github/workflows/build-apk.yml` });
  }
  if (fs.existsSync(guideFile)) {
    archive.file(guideFile, { name: `${root}/GITHUB_APK_GUIDE.md` });
  }
  archive.finalize();
});

// 7. Real Download: PWA Package ZIP
app.get('/api/downloads/pwa-zip', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="IMRAN-TV-ASTRO-PWA.zip"');

  const archive = new ZipArchive({ zlib: { level: 9 } });
  archive.on('error', (err: Error) => {
    if (!res.headersSent) res.status(500).json({ error: err.message });
  });
  archive.pipe(res);

  const distDir = path.resolve(__dirname, 'dist');
  const publicDir = path.resolve(__dirname, 'public');

  if (fs.existsSync(distDir)) {
    archive.directory(distDir, 'IMRAN-TV-ASTRO-PWA/dist');
  }
  if (fs.existsSync(publicDir)) {
    archive.directory(publicDir, 'IMRAN-TV-ASTRO-PWA/public');
  }

  archive.append(
    `# IMRAN TV ASTRO — Pakej PWA
1. Muat naik kandungan folder \`dist/\` ke pelayan HTTPS (Netlify, Cloudflare Pages, Nginx atau Cloud Run).
2. Buka alamat HTTPS dalam Chrome / Edge / TV Browser.
3. Tekan **Pasang PWA** atau **Add to Home Screen**.
4. Pastikan mod **Landscape** diaktifkan untuk pengalaman TV Box TX6 1920x1080 terbaik.
`,
    { name: 'IMRAN-TV-ASTRO-PWA/README_PWA.md' }
  );
  archive.finalize();
});

// 8. Real Download: Complete Source Code ZIP
app.get('/api/downloads/source-zip', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="IMRAN-TV-ASTRO-Source.zip"');

  const archive = new ZipArchive({ zlib: { level: 9 } });
  archive.on('error', (err: Error) => {
    if (!res.headersSent) res.status(500).json({ error: err.message });
  });
  archive.pipe(res);

  const files = [
    'index.html',
    'package.json',
    'tsconfig.json',
    'vite.config.ts',
    'server.ts',
    'metadata.json',
    '.gitignore',
    '.editorconfig',
    '.env.example',
    'README.md',
    'GITHUB_APK_GUIDE.md',
  ];
  for (const f of files) {
    const full = path.resolve(__dirname, f);
    if (fs.existsSync(full)) {
      archive.file(full, { name: `IMRAN-TV-ASTRO-Source/${f}` });
    }
  }
  for (const dirName of ['src', 'public', 'android-tv', '.github']) {
    const dirPath = path.resolve(__dirname, dirName);
    if (fs.existsSync(dirPath)) {
      archive.directory(dirPath, `IMRAN-TV-ASTRO-Source/${dirName}`);
    }
  }

  archive.finalize();
});

// Health ping & public app URL info
app.get('/api/ping', (_req, res) => {
  res.json({ status: 'ok', app: 'IMRAN TV ASTRO', channels: DEFAULT_CHANNELS.length });
});

app.get('/api/app-info', (req: Request, res: Response) => {
  const host = req.get('host') || `localhost:${PORT}`;
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const appUrl = process.env.APP_URL || `${proto}://${host}`;
  res.json({
    name: 'IMRAN TV ASTRO',
    appUrl,
    manifestUrl: `${appUrl.replace(/\/$/, '')}/manifest.webmanifest`,
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IMRAN TV ASTRO server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

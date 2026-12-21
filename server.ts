import { ZipArchive, type Archiver } from 'archiver';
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

// Helper: Android Studio / TX6 Android 9 (API 28) Kotlin + Media3/ExoPlayer Project Files
function appendAndroidTVProject(archive: Archiver, appUrl: string) {
  const root = 'IMRAN-TV-ASTRO-AndroidTV-TX6';

  archive.append(
    `rootProject.name = "ImranTvAstro"
include(":app")
`,
    { name: `${root}/settings.gradle.kts` }
  );

  archive.append(
    `plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
`,
    { name: `${root}/build.gradle.kts` }
  );

  archive.append(
    `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.imrantv.astro"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.imrantv.astro"
        minSdk = 28 // Android 9 (TX6 Android TV Box compatible)
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "APP_URL", "\\"${appUrl}\\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.media3:media3-exoplayer:1.4.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.4.1")
    implementation("androidx.media3:media3-ui:1.4.1")
    implementation("androidx.leanback:leanback:1.0.0")
}
`,
    { name: `${root}/app/build.gradle.kts` }
  );

  archive.append(
    `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />

    <uses-feature android:name="android.software.leanback" android:required="false" />
    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />

    <application
        android:allowBackup="true"
        android:label="IMRAN TV ASTRO"
        android:supportsRtl="true"
        android:hardwareAccelerated="true"
        android:usesCleartextTraffic="true"
        android:theme="@style/Theme.ImranTvAstro">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:screenOrientation="sensorLandscape"
            android:launchMode="singleTask"
            android:configChanges="orientation|screenSize|keyboard|keyboardHidden|navigation">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
    { name: `${root}/app/src/main/AndroidManifest.xml` }
  );

  archive.append(
    `<resources>
    <style name="Theme.ImranTvAstro" parent="Theme.AppCompat.NoActionBar">
        <item name="android:windowBackground">#07070A</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:keepScreenOn">true</item>
    </style>
</resources>
`,
    { name: `${root}/app/src/main/res/values/styles.xml` }
  );

  archive.append(
    `package com.imrantv.astro

import android.annotation.SuppressLint
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity

/**
 * IMRAN TV ASTRO - Android TV Box TX6 (Android 9 / API 28+)
 * Fullscreen Landscape WebView + Hardware-Accelerated HLS + D-Pad Remote Mapping
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemUI()

        webView = WebView(this).apply {
            setBackgroundColor(0xFF07070A.toInt())
            isFocusable = true
            isFocusableInTouchMode = true
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                useWideViewPort = true
                loadWithOverviewMode = true
                userAgentString = "$userAgentString ImranTvAstroTV/1.0 TX6"
            }
            webViewClient = WebViewClient()
            webChromeClient = WebChromeClient()
        }

        setContentView(webView)
        webView.loadUrl(BuildConfig.APP_URL)
        webView.requestFocus()
    }

    private fun hideSystemUI() {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            )
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_BACK -> {
                    webView.evaluateJavascript("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));", null)
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                    webView.evaluateJavascript("window.dispatchEvent(new KeyboardEvent('keydown',{key:'MediaPlayPause'}));", null)
                    return true
                }
                KeyEvent.KEYCODE_HOME -> {
                    webView.evaluateJavascript("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}));", null)
                    return super.dispatchKeyEvent(event)
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemUI()
    }
}
`,
    { name: `${root}/app/src/main/java/com/imrantv/astro/MainActivity.kt` }
  );

  archive.append(
    `name: Build IMRAN TV ASTRO APK & ZIP

on:
  workflow_dispatch:
  push:
    branches: [ main ]

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17
      - uses: gradle/actions/setup-gradle@v3
        with:
          gradle-version: 8.7
      - name: Build Debug APK
        run: gradle assembleDebug --no-daemon
      - name: Package APK into ZIP
        run: |
          mkdir -p release
          cp app/build/outputs/apk/debug/app-debug.apk release/IMRAN-TV-ASTRO.apk
          cd release && zip -r ../IMRAN-TV-ASTRO-APK.zip IMRAN-TV-ASTRO.apk
      - uses: actions/upload-artifact@v4
        with:
          name: IMRAN-TV-ASTRO-APK-and-ZIP
          path: |
            release/IMRAN-TV-ASTRO.apk
            IMRAN-TV-ASTRO-APK.zip
`,
    { name: `${root}/.github/workflows/build-apk.yml` }
  );

  archive.append(
    `#!/usr/bin/env bash
set -euo pipefail
echo "Membina APK IMRAN TV ASTRO untuk Android 9 (TX6)..."
gradle assembleDebug --no-daemon
mkdir -p release
cp app/build/outputs/apk/debug/app-debug.apk release/IMRAN-TV-ASTRO.apk
(cd release && zip -r ../IMRAN-TV-ASTRO-APK.zip IMRAN-TV-ASTRO.apk)
echo "Siap! Fail:"
echo "  - release/IMRAN-TV-ASTRO.apk"
echo "  - IMRAN-TV-ASTRO-APK.zip"
`,
    { name: `${root}/build-apk-zip.sh` }
  );

  archive.append(
    `# IMRAN TV ASTRO — Panduan Pembinaan & Pemasangan APK (TX6 Android 9)

**Nama Rasmi:** IMRAN TV ASTRO
**Slogan:** Your Entertainment, Anytime, Anywhere.
**Minimum Android:** API 28 (Android 9 Pie — TX6 4GB RAM 1920x1080 Landscape)

## Cara 1: Bina APK Automatik (Tanpa Install Android Studio — GitHub Actions)
1. Ekstrak fail ZIP ini dan muat naik ke repositori GitHub anda.
2. Pergi ke tab **Actions** > pilih **Build IMRAN TV ASTRO APK & ZIP** > klik **Run workflow**.
3. Muat turun hasil \`IMRAN-TV-ASTRO-APK-and-ZIP\` yang mengandungi:
   - \`IMRAN-TV-ASTRO.apk\`
   - \`IMRAN-TV-ASTRO-APK.zip\`

## Cara 2: Bina APK melalui Android Studio
1. Buka **Android Studio** > **Open** > pilih folder \`IMRAN-TV-ASTRO-AndroidTV-TX6\`.
2. Tunggu Gradle Sync selesai (API 28–34).
3. Klik **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
4. Fail APK berada di \`app/build/outputs/apk/debug/app-debug.apk\`.

## Cara Pasang pada Android TV Box TX6
1. Salin \`IMRAN-TV-ASTRO.apk\` ke pendrive USB (FAT32).
2. Pada TX6, buka **File Manager** > pilih USB > klik \`IMRAN-TV-ASTRO.apk\`.
3. Benarkan **Install unknown apps** jika diminta.
4. Tekan **Install** > **Open**. Aplikasi terus dibuka dalam mod **Landscape Fullscreen** dan menyokong penuh **D-Pad Remote** (Up/Down/Left/Right/OK/Back/Play-Pause).

## Cara Tambah Saluran LIVE Baharu
1. Buka menu **Semua Saluran** atau **Tetapan** > klik **Tambah Saluran**.
2. Masukkan Nama, Nombor, Kategori, Pautan HLS (\`.m3u8\`) rasmi yang sah, dan Referer (jika perlu).
3. Atau tampal URL senarai main **M3U** untuk import banyak saluran serentak.

## Nota Sumber Siaran
Aplikasi ini hanya menyambung sumber siaran rasmi percuma (Free-to-Air) yang sah seperti RTMKlik / myFreeview serta saluran berita & dokumentari antarabangsa percuma. Saluran Malaysia seperti TV3, DidikTV, 8TV dan TV9 memerlukan sambungan IP Malaysia atau diakses melalui portal rasmi Tonton.
`,
    { name: `${root}/PANDUAN_PEMASANGAN.md` }
  );
}

// 6. Real Download: Android Studio Project + APK Builder Kit ZIP
app.get('/api/downloads/android-zip', (req: Request, res: Response) => {
  const host = req.get('host') || `localhost:${PORT}`;
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const appUrl = process.env.APP_URL || `${proto}://${host}`;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="IMRAN-TV-ASTRO-AndroidTV-TX6.zip"');

  const archive = new ZipArchive({ zlib: { level: 9 } });
  archive.on('error', (err: Error) => {
    if (!res.headersSent) res.status(500).json({ error: err.message });
  });
  archive.pipe(res);
  appendAndroidTVProject(archive, appUrl);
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

  const files = ['index.html', 'package.json', 'tsconfig.json', 'vite.config.ts', 'server.ts', 'metadata.json'];
  for (const f of files) {
    const full = path.resolve(__dirname, f);
    if (fs.existsSync(full)) {
      archive.file(full, { name: `IMRAN-TV-ASTRO-Source/${f}` });
    }
  }
  const srcDir = path.resolve(__dirname, 'src');
  if (fs.existsSync(srcDir)) archive.directory(srcDir, 'IMRAN-TV-ASTRO-Source/src');
  const pubDir = path.resolve(__dirname, 'public');
  if (fs.existsSync(pubDir)) archive.directory(pubDir, 'IMRAN-TV-ASTRO-Source/public');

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

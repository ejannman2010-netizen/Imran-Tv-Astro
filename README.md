# IMRAN TV ASTRO

> **Your Entertainment, Anytime, Anywhere.**

Aplikasi Live TV digital percuma untuk **semua peranti Android 9 / API 28 ke atas (telefon, tablet, foldable & Android TV Box TX6)** serta pelayar web (PWA) dengan tema hitam-ungu, sokongan penuh sentuhan dan remote D-Pad, pemain HLS adaptif, TV Guide (EPG) sebenar Malaysia dan penyambung siaran pelayan.

## Struktur Projek

| Folder / Fail | Fungsi |
| :--- | :--- |
| `src/data/channels.ts` | Senarai saluran TV (edit di sini untuk tambah/ubah saluran lalai) |
| `src/data/translations.ts` | Teks antaramuka dwibahasa (Bahasa Melayu & English) |
| `src/components/LivePlayer.tsx` | Pemain video HLS (`hls.js`) adaptif + paparan *Live tiada* |
| `src/components/EPGView.tsx` | TV Guide (EPG) sebenar daripada XMLTV Malaysia |
| `server.ts` | Pelayan Express: proxy HLS, EPG parser, semak status saluran & muat turun |
| `public/` | Manifest PWA, Service Worker (`sw.js`) dan ikon PNG/SVG |
| `android-tv/` | Projek Android Studio Kotlin universal (minSdk 28, telefon, tablet, foldable & TX6 TV Box) |
| `.github/workflows/build-apk.yml` | Auto-bina `IMRAN-TV-ASTRO.apk` & `IMRAN-TV-ASTRO-APK.zip` ke **Releases** |
| `.github/workflows/ci-web.yml` | Semakan TypeScript & `vite build` automatik setiap kali kod diedit |

## Jalankan Secara Lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:3000`. Untuk semak ralat TypeScript & binaan produksi:

```bash
npm run lint
npm run build
```

## Muat Turun APK ZIP daripada GitHub

1. Push atau edit kod di branch `main` pada GitHub.
2. Pergi ke tab **Actions** — workflow **Build IMRAN TV ASTRO APK & APK ZIP** akan berjalan automatik.
3. Setelah selesai, muat turun **`IMRAN-TV-ASTRO-APK.zip`** atau **`IMRAN-TV-ASTRO.apk`** di halaman **Releases**.
4. Ekstrak dalam **File Manager** pada telefon, tablet atau TV Box TX6 (Android 9+) dan tekan `IMRAN-TV-ASTRO.apk` untuk pasang.

Lihat panduan terperinci di [`GITHUB_APK_GUIDE.md`](GITHUB_APK_GUIDE.md).

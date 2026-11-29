# System Map

## Overview
NoorSakinah is a React + TypeScript + Vite web application with Vitest for unit/component testing and vanilla CSS theming.

## Current Structure
- `index.html` — Root HTML document (`title: NoorSakinah`), PWA manifest (`./manifest.webmanifest`), `theme-color` (`#07251E`), favicon/apple-touch-icon (`./logo.png`), loads `./css/style.css` and `/src/main.tsx` (zero remote Google Fonts).
- `css/style.css` — Vanilla CSS stylesheet defining `:root` (Cream Light) and `[data-theme="dark"]` (Midnight Emerald) tokens, font variables (`--font-ui`, `--font-bn`, `--font-ar`), responsive header/desktop pill nav, mobile bottom tab bar with safe-area padding, button primitives, Quran browser/reader with `.ayah-card-active`, persistent `.audio-player-bar`, slide-up `TafsirDrawer`, and Settings controls including `.reciter-grid`.
- `public/` — Static assets (`logo.png`, `manifest.webmanifest`, `.gitkeep`).
- `src/i18n/translations.ts` — Bilingual (`en` / `bn`) dictionary and `t(lang, key)` helper with English fallback.
- `src/services/integrity.ts` — Web Crypto SHA-256 integrity verifier (`IntegrityError`, `normalizeSha256`, `sha256Hex`, `verifySha256`).
- `src/services/offlineDb.ts` — Zero-runtime-dependency IndexedDB offline pack store (`noorsakinah_offline_v1`, `DB_VERSION = 2`, stores `packs` and `pack_meta`) enforcing SHA-256 verification and JSON parsing before persistence (`saveVerifiedPack`, `getPack`, `listPacks` reading exclusively from `pack_meta`, `deletePack`, `getTotalStoredBytes`, `clearAllPacks`, `closeOfflineDb`).
- `src/services/contentRegistry.ts` — Language-keyed Content Pack Registry (`TRANSLATION_EDITIONS`, `TAFSIR_EDITIONS` for `bn`/`en`), locked API base URLs, `PACK_CHECKSUM_MANIFEST`, deterministic URL/packId builders, and `stripHtmlToSafeText` sanitizer.
- `src/services/quranApi.ts` — Cache-first, SHA-256-verified Quran/Translation/Tafsir API client (`fetchSurahList` with `info.min.json` fallback, `fetchSurahVerses`, `fetchSurahTafsir`, `assertValidSurahNumber`) backed by `offlineDb.ts`.
- `src/services/hadithRegistry.ts` — Verified `fawazahmed0/hadith-api@1` registry (`HADITH_API_CDN_BASE`, `HADITH_COLLECTIONS` for 7 collections with `en`/`bn`/`ar` slugs, `isValidHadithCollectionId`, `getHadithCollectionById`, `localizeHadithSectionTitle` Bangla chapter localizer, and `info.json`/section URL & packId builders).
- `src/services/hadithApi.ts` — Cache-first, SHA-256-verified Hadith section service (`fetchHadithSections` sharing one cached `info.json` pack, `fetchHadithSection` with `bn`→`en` fallback, Arabic merge, graceful Arabic failure, and HTML sanitization, `assertValidHadithSectionNumber`) backed by `offlineDb.ts`.
- `src/services/prayerTimesApi.ts` — Offline-first, SHA-256-verified AlAdhan Hanafi Prayer Times service (`BANGLADESH_CITY_PRESETS`, `loadPrayerPrefs`/`savePrayerPrefs`, `fetchMonthlyPrayerTimes`/`fetchDailyPrayerTimes` cached as `kind: 'prayer'` in `offlineDb.ts`, `computeNextPrayer`, `formatPrayerTime12h`, `formatCountdown`).
- `src/services/audioRegistry.ts` — Curated EveryAyah reciter registry (`AUDIO_RECITERS`, `DEFAULT_RECITER_ID`, `getReciterById`, `isValidReciterId`) and zero-padded MP3 URL builder (`buildEveryAyahUrl`).
- `src/services/nativeMediaSession.ts` — Unified `MediaSessionBridge` (`createMediaSessionBridge`) using `navigator.mediaSession` on web and lazy-loading `@capgo/capacitor-media-session` on Capacitor native WebViews.
- `src/services/firebaseSync.ts` — Strictly optional Firebase Auth (Google Sign-In) & Firestore user-progress adapter (`isFirebaseConfigured`, `createFirebaseSyncAdapter`, `CloudSyncAdapter`) with safe no-op fallback when unconfigured.
- `src/store/preferences.tsx` — `PreferencesProvider` and `usePreferences()` managing `theme`, `lang`, and `arabicScript` in `localStorage` (`noorsakinah_prefs_v1`) and syncing `data-theme` and `lang` on `<html>`.
- `src/store/bookmarks.tsx` — `BookmarksProvider` and `useBookmarks()` managing Quran ayah bookmarks, Hadith bookmarks (`HadithBookmark`, `buildHadithBookmarkKey`, `sanitizeHadithBookmark`), and last-read state in `localStorage` (`noorsakinah_reading_v1`), plus deterministic `mergeReadingStates`.
- `src/store/audioPlayer.tsx` — `AudioPlayerProvider` and `useAudioPlayer()` managing ayah-by-ayah playback, auto-advance, `localStorage` reciter persistence (`noorsakinah_audio_v1`), and Media Session integration via `nativeMediaSession.ts`.
- `src/store/worshipTracker.tsx` — `WorshipTrackerProvider` and `useWorshipTracker()` managing local-first daily 5x Salat check-ins, prayer streaks, Quran/study progress (`noorsakinah_worship_v1`), and deterministic `mergeWorshipStates` for cloud sync.
- `src/store/authSync.tsx` — `AuthSyncProvider` and `useAuthSync()` orchestrating optional Google Sign-In, deterministic Worship + Bookmarks merge on auth change, debounced Firestore auto-save, and account-switch/offline safety.
- `src/views/QuranView.tsx` — Searchable 114-surah browser and bilingual ayah reader with bookmarking, `Play Surah` / per-ayah `Play`/`Pause` controls, active-ayah highlighting, and `onOpenTafsir` integration.
- `src/views/HadithView.tsx` — Three-level Hadith browser and reader (7 collections grid, searchable Bangla-localized chapter list, and bilingual/Arabic hadith reader with per-hadith bookmarking, grades, references, `Cached offline` badge, and Prev/Next chapter navigation) wired to `#/hadith[/:collection[/:section]]`.
- `src/views/TodayView.tsx` — Daily dashboard featuring the offline-first AlAdhan Hanafi Prayer Times card (5x Salat + Sunrise, Hijri date, Next Prayer countdown, Bangladesh city selector, Hanafi/Shafi toggle, `Cached offline` badge), 5x Salat check-ins, prayer streaks, Quran/study progress bar & quick-log actions, and Continue Reading CTA.
- `src/views/StudyView.tsx` — Personal study hub listing saved Quran ayah bookmarks, saved Hadith bookmarks (`onOpenHadith`), and an IndexedDB SHA-256-verified Offline Content Pack Manager.
- `src/components/AudioPlayerBar.tsx` — Persistent accessible audio player bar displaying active surah/ayah, localized reciter name, loading/error status, and Prev/Play-Pause-Retry/Next/Stop controls.
- `src/components/TafsirDrawer.tsx` — Accessible slide-up tafsir sheet with language-matched edition switcher, safe plain-text rendering, cache badge, and retry/escape/backdrop handling.
- `src/main.tsx` — React 19 `createRoot` entry point importing self-hosted `@fontsource/amiri` and `@fontsource/noto-sans-bengali` CSS and wrapping `<App />` in `<PreferencesProvider>`, `<BookmarksProvider>`, `<WorshipTrackerProvider>`, `<AuthSyncProvider>`, and `<AudioPlayerProvider>`.
- `src/App.tsx` — Responsive 5-tab application shell (`today`, `quran`, `hadith`, `study`, `settings`) with `#/...` and `#/quran/:surah` hash routing, `TodayView`, `QuranView`, `StudyView`, `AudioPlayerBar`, `TafsirDrawer`, brand header, quick toggles, inline SVG icons, and Settings controls (including Reciter, Auto-Advance, and live optional Google Sign-In & Cloud Sync panel).
- `src/tests/setup.ts` — Vitest + `@testing-library/react` `cleanup()` setup.
- `src/tests/app.test.tsx` — Component tests for 5-tab navigation, `#/quran/:surah` deep-linking/fallback (including trailing slash), language/theme toggles, Settings controls (including Reciter & Auto-Advance), and the Settings Cloud Sync panel across unconfigured, signed-out, and signed-in modes (`en`/`bn`).
- `src/tests/audioPlayerBar.test.tsx` — Component tests for `AudioPlayerBar` playback controls, Next/Prev stepping, Stop dismissal, and Bangla localization.
- `src/tests/offlineStorage.test.ts` — Unit tests for `integrity.ts` and `offlineDb.ts` (including `pack_meta` synchronization and v1→v2 upgrade backfill) using `fake-indexeddb/auto` against `jsdom`.
- `src/tests/preferences.test.tsx` — Unit/component tests for `i18n` fallback and `PreferencesProvider` persistence/sanitization.
- `src/tests/quranApi.test.ts` — Unit tests for `contentRegistry.ts` and `quranApi.ts` with mocked `fetchImpl` and `fake-indexeddb/auto`.
- `src/tests/hadithApi.test.ts` — Unit tests for `hadithRegistry.ts` and `hadithApi.ts` covering URL/guard helpers, shared `info.json` caching, EN/BN + Arabic merging, `bn`→`en` fallback, graceful Arabic failure, and `IntegrityError` guards.
- `src/tests/prayerTimesApi.test.ts` — Unit tests for `prayerTimesApi.ts` covering Bangladesh presets, preference sanitization/storage resilience, year/month & timing validation, monthly IndexedDB caching, `IntegrityError` guards, 12h formatting (`en`/`bn`), and next-prayer countdowns.
- `src/tests/quranView.test.tsx` — Component tests for `BookmarksProvider` and `QuranView`.
- `src/tests/hadithView.test.tsx` — Component tests for `HadithView` covering 7 collections (`en`/`bn`), chapter loading & search, hadith reader (Arabic, localized text, grades, reference, `Cached offline` badge), Prev/Next chapter navigation, graceful empty Arabic, and error retry.
- `src/tests/tafsirDrawer.test.tsx` — Component tests for `TafsirDrawer` loading, edition switching, missing-ayah fallback, error retry, and `Escape`/backdrop close.
- `src/tests/audioPlayer.test.tsx` — Unit and component tests for `audioRegistry.ts` and `AudioPlayerProvider` (playback, auto-advance, `localStorage` persistence, error handling, and Media Session API).
- `src/tests/nativeMediaSession.test.ts` — Unit tests for `createMediaSessionBridge()` covering web `navigator.mediaSession`, native Capacitor plugin delegation, and silent error fallback.
- `src/tests/worshipTracker.test.tsx` — Unit and hook tests for `worshipTracker.tsx` (`getLocalDateKey`, `isValidDateKey`, `computeSalatStreak`, `mergeWorshipStates`, and `WorshipTrackerProvider`).
- `src/tests/todayAndStudyView.test.tsx` — Component tests for `TodayView` (AlAdhan prayer times card, EN/BN 12h formatting, Next Prayer countdown, city/school persistence, offline cache, non-blocking error retry, 5x Salat check-in, streaks, quick-log, Continue Reading) and `StudyView` (bookmarks, IndexedDB pack manager, delete/clear).
- `src/tests/authSync.test.tsx` — Unit and provider tests for `mergeReadingStates`, `firebaseSync.ts` config/no-op fallback, and `AuthSyncProvider` (merge on sign-in, debounced save, sign-out cancellation, error recovery).
- `.github/workflows/deploy-web.yml` — GitHub Actions CI/CD workflow running `npm ci`, typecheck, Vitest, Vite build, and deploying `dist/` to GitHub Pages.
- `.github/workflows/build-android.yml` — GitHub Actions CI workflow running typecheck, Vitest, Vite build, `npx cap sync android`, `./gradlew assembleDebug`, and uploading `NoorSakinah-android-debug-apk`.
- `capacitor.config.ts` — Capacitor configuration (`appId: 'com.noorsakinah.app'`, `webDir: 'dist'`, HTTPS Android scheme, `#07251E` background).
- `android/` — Generated Capacitor Android project hardened with HTTPS-only `network_security_config.xml` and foreground media playback / notification permissions in `AndroidManifest.xml`.
- `.env.example` — Template documenting optional public `VITE_FIREBASE_*` environment variables.
- `vite.config.ts` — Combined Vite (`base: './'`) and Vitest (`jsdom`) configuration.
- `tsconfig.json` — Strict TypeScript configuration (`noEmit: true`).
- `GEMINI.md` — Locked engineering invariants and verification gate.

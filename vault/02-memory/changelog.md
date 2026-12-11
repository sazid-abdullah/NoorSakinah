# Changelog

## Step 1 — Bootstrap App Shell & Architecture Memory (2026-11-27)
- Initialized React 19 + TypeScript (strict) + Vite + Vitest (`jsdom` + `@testing-library/react`) project configuration.
- Created `index.html` and `css/style.css` with Cream Light (`:root`) and Midnight Emerald (`[data-theme="dark"]`) CSS tokens.
- Added minimal `src/main.tsx`, `src/App.tsx`, and smoke test `src/tests/app.test.tsx`.
- Added `GEMINI.md` invariants and `vault/` architecture memory (`system-map.md`, `decisions-and-bugs.md`, `changelog.md`).

## Step 2A — Config Fixes, Bilingual i18n, and Preferences Store (2026-11-28)
- Set `base: './'` and `setupFiles: ['./src/tests/setup.ts']` in `vite.config.ts` with Testing Library `cleanup()` in `src/tests/setup.ts`; added `src/i18n/translations.ts` (`en`/`bn` with English fallback) and `src/store/preferences.tsx` (`PreferencesProvider` with `localStorage` persistence and DOM sync), verified by `src/tests/preferences.test.tsx`.

## Step 2B — Responsive 5-Tab App Shell & Settings (2026-11-28)
- Built the responsive 5-tab `App` shell (`today`, `quran`, `hadith`, `study`, `settings`) with hash routing, `./logo.png` header, quick `en`/`bn` and theme toggles, mobile bottom tab bar, and Settings controls in `src/App.tsx`, `css/style.css`, and `index.html`, wrapped in `PreferencesProvider` and verified by `src/tests/app.test.tsx`.

## Step 3A — SHA-256 Integrity Verifier & IndexedDB Offline Pack Store (2026-11-28)
- Added `src/services/integrity.ts` (Web Crypto SHA-256 verification) and `src/services/offlineDb.ts` (zero-runtime-dependency IndexedDB pack store `noorsakinah_offline_v1`), verified by `src/tests/offlineStorage.test.ts` with `fake-indexeddb`.

## Step 3B — Content Pack Registry & Verified Quran/Tafsir API Service (2026-11-28)
- Added `src/services/contentRegistry.ts` (`TRANSLATION_EDITIONS`, `TAFSIR_EDITIONS`, URL/packId builders, `stripHtmlToSafeText`) and `src/services/quranApi.ts` (cache-first, SHA-256-verified `fetchSurahList`, `fetchSurahVerses`, `fetchSurahTafsir`), verified by `src/tests/quranApi.test.ts`.

## Step 4A — Bookmarks Store & Bilingual QuranView (2026-11-28)
- Added `src/store/bookmarks.tsx` (`BookmarksProvider`, `useBookmarks`, `noorsakinah_reading_v1`), `src/views/QuranView.tsx` (searchable Surah list + Indo-Pak/Uthmani & `bn`/`en` Ayah reader with bookmarking and `onOpenTafsir` hook), and `en`/`bn` keys in `src/i18n/translations.ts`, verified by `src/tests/quranView.test.tsx`.

## Step 4B — TafsirDrawer, App Integration & Quran/Drawer Styling (2026-11-28)
- Added `src/components/TafsirDrawer.tsx`, wired `BookmarksProvider`, `QuranView`, `#/quran/:surah` hash routing, and `TafsirDrawer` into `src/main.tsx` and `src/App.tsx`, added Cream/Emerald styles + `.desktop-tab-btn` border fix in `css/style.css`, and verified with `src/tests/app.test.tsx` and `src/tests/tafsirDrawer.test.tsx`.

## Step 5A — EveryAyah Reciter Registry & AudioPlayerProvider Store (2026-11-28)
- Added `src/services/audioRegistry.ts` (`AUDIO_RECITERS`, `buildEveryAyahUrl`) and `src/store/audioPlayer.tsx` (`AudioPlayerProvider`, `useAudioPlayer`, `noorsakinah_audio_v1`, auto-advance, and Media Session API controls), verified by `src/tests/audioPlayer.test.tsx`.

## Step 5B — AudioPlayerBar, QuranView Playback, Settings & Step 4B Polish (2026-11-28)
- Wired `AudioPlayerProvider` in `src/main.tsx`, built `src/components/AudioPlayerBar.tsx`, added `Play Surah`, per-ayah Play/Pause, and active-ayah highlighting to `src/views/QuranView.tsx`, added Reciter/Auto-Advance controls and Step 4B polish fixes to `src/App.tsx` and `css/style.css`, and verified with `src/tests/app.test.tsx`, `src/tests/quranView.test.tsx`, and `src/tests/audioPlayerBar.test.tsx`.

## Step 6A — WorshipTrackerProvider Store & Streak/Merge Logic (2026-11-28)
- Added `src/store/worshipTracker.tsx` (`WorshipTrackerProvider`, `useWorshipTracker`, `noorsakinah_worship_v1`, local date helpers, 5x Salat streak calculation, and deterministic `mergeWorshipStates`), verified by `src/tests/worshipTracker.test.tsx`.

## Step 6B — TodayView, StudyView, App Wiring & Mobile Audio Bar Polish (2026-11-28)
- Created `src/views/TodayView.tsx` and `src/views/StudyView.tsx`, wired `WorshipTrackerProvider`, `TodayView`, and `StudyView` into `src/main.tsx` and `src/App.tsx`, added `--bottom-nav-h` clearance and Today/Study styles in `css/style.css`, and verified with `src/tests/app.test.tsx` and `src/tests/todayAndStudyView.test.tsx`.

## Step 6C — Optional Firebase Auth & Firestore Sync Layer (2026-11-28)
- Added `firebase` dependency, `.env.example`, `src/services/firebaseSync.ts`, `mergeReadingStates` in `src/store/bookmarks.tsx`, and `src/store/authSync.tsx` (`AuthSyncProvider`, `useAuthSync`), verified by `src/tests/authSync.test.tsx`.

## Step 6D — Settings Cloud Sync Panel & App Shell Wiring (2026-11-28)
- Wired `AuthSyncProvider` into `src/main.tsx`, upgraded the Settings Offline & Sync card in `src/App.tsx` and `css/style.css` into a live optional Google Sign-In & Cloud Sync panel with bilingual `en`/`bn` keys in `src/i18n/translations.ts`, and added mode/localization tests in `src/tests/app.test.tsx`.

## Step 7A — Pre-Packaging Service & Store Hardening (2026-11-28)
- Dynamically lazy-loaded Firebase SDK (`firebase/app`, `firebase/auth`, `firebase/firestore/lite`) in `src/services/firebaseSync.ts` with Capacitor WebView `signInWithRedirect` guard, preserved mid-flight edits in `src/store/authSync.tsx`, fixed fallback/multi-pack SHA-256 resolution in `src/services/contentRegistry.ts` & `src/services/quranApi.ts`, added `db.onclose` recovery in `src/services/offlineDb.ts`, and added regression tests.

## Step 7B — Offline Fonts, PWA Manifest, UI Polish & GitHub Pages CI/CD (2026-11-28)
- Self-hosted `@fontsource/amiri` and `@fontsource/noto-sans-bengali` in `src/main.tsx`, added `public/manifest.webmanifest` and PWA `<meta>`/`<link>` tags in `index.html` (removing Google Fonts), closed the 4 UI polish items in `QuranView`, `TodayView`, `StudyView`, and `App`, and added `.github/workflows/deploy-web.yml`.

## Step 7C — Capacitor Android Packaging, Media Session Bridge & APK CI (2026-11-28)
- Added Capacitor Android (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli`, `@capgo/capacitor-media-session`), `capacitor.config.ts`, HTTPS-only `android/` hardening, `src/services/nativeMediaSession.ts` wired into `src/store/audioPlayer.tsx`, `src/tests/nativeMediaSession.test.ts`, and `.github/workflows/build-android.yml`.

## Step 7D — Device Testing Fixes, Cream Light Polish & Android Branding (2026-11-29)
- Added top-level JSON array Tafsir parsing (`src/services/quranApi.ts`) with paragraph-preserving HTML sanitization (`src/services/contentRegistry.ts`), fixed mobile Surah grid overflow and bottom audio-bar alignment while enriching Cream Light (`css/style.css`), generated branded Android icons/splash from `public/logo.png`, and aligned `.github/workflows/deploy-web.yml` to Node 22.

## Step 7E-1 — Concise Default Tafsir Editions & Surah Info API (2026-11-29)
- Set `bn-tafsir-ahsanul-bayaan` and `en-al-jalalayn` as concise default Tafsir editions while preserving classical editions, added `buildSurahInfoUrl`/`buildSurahInfoPackId` (`src/services/contentRegistry.ts`), added cache-first `fetchSurahInfo()` with `bn`→`en` fallback and hardened `parseTafsirEntries()` (`src/services/quranApi.ts`), and updated tests in `src/tests/quranApi.test.ts` and `src/tests/tafsirDrawer.test.tsx`.

## Step 7E-2 — Surah Tafsir Mode, Prev/Next Navigation & Grouped Fallback (2026-11-29)
- Added bilingual Surah/navigation Tafsir keys (`src/i18n/translations.ts`), upgraded `TafsirDrawer` (`src/components/TafsirDrawer.tsx`, `css/style.css`) with Surah Overview + full-surah mode, cache-preserving Prev/Next Ayah navigation, `pre-line` paragraph rendering, and grouped-ayah fallback, and wired the `Surah Tafsir` toolbar button through `QuranView` and `App` with test coverage in `tafsirDrawer.test.tsx` and `quranView.test.tsx`.

## Step 7F — Light/Dark Contrast Overhaul, Deep Emerald Header & Today Copy (2026-11-29)
- Overhauled `:root` (Alabaster & Deep Emerald) and `[data-theme="dark"]` (monotonic Midnight Emerald elevation) tokens in `css/style.css` with `--header-*`, `--primary-bg`, `--control-bg`, and `--border-strong` separation across buttons, controls, and bars, and replaced the placeholder `todayDescription` in `src/i18n/translations.ts`.

## Step 8A — Offline-First Hadith Service Layer & `pack_meta` Store Optimization (2026-11-29)
- Upgraded `src/services/offlineDb.ts` to `DB_VERSION = 2` with a synchronized `pack_meta` store and v1→v2 backfill so `listPacks()` skips payload blobs, and added `src/services/hadithRegistry.ts` and `src/services/hadithApi.ts` backed by `fawazahmed0/hadith-api@1`, verified in `src/tests/offlineStorage.test.ts` and `src/tests/hadithApi.test.ts`.

## Step 8B — Hadith Browser & Reader UI, Deep-Linking & Styles (2026-11-29)
- Built `src/views/HadithView.tsx` (7 collections, searchable chapters, bilingual/Arabic hadith reader with grades, references, `Cached offline` badge, and Prev/Next chapter navigation), wired `#/hadith[/:collection[/:section]]` in `src/App.tsx`, added EN/BN strings in `src/i18n/translations.ts` and mobile-safe token styles in `css/style.css`, verified in `src/tests/hadithView.test.tsx` and `src/tests/app.test.tsx`.

## Step 8C — Offline-First AlAdhan Hanafi Prayer Times Service (2026-11-29)
- Added `src/services/prayerTimesApi.ts` (8 Bangladesh presets defaulting to Dhaka/Karachi/Hanafi, preference storage helpers, monthly IndexedDB caching with `kind: 'prayer'`, 12h `en`/`bn` formatting, and next-prayer countdown calculation), verified in `src/tests/prayerTimesApi.test.ts`.

## Step 8D — Prayer Times Card in TodayView, i18n & Styles (2026-11-29)
- Integrated the offline-first AlAdhan Hanafi Prayer Times card into `src/views/TodayView.tsx` (wired via `fetchImpl` in `src/App.tsx`) with `en`/`bn` strings in `src/i18n/translations.ts` and mobile-safe token styles in `css/style.css`, verified in `src/tests/todayAndStudyView.test.tsx`.

## Step 9A — Hadith Bookmarks Store Extension & Bangla Chapter Title Localizer (2026-11-29)
- Extended `src/store/bookmarks.tsx` with `HadithBookmark` storage, validation, and deterministic `mergeReadingStates` sync, and added `localizeHadithSectionTitle` to `src/services/hadithRegistry.ts`, verified in `src/tests/authSync.test.tsx`, `src/tests/quranView.test.tsx`, and `src/tests/hadithApi.test.ts`.

## Step 9B — Hadith Bookmarks UI, Bangla Chapter Localization & StudyView Integration (2026-11-29)
- Wired per-hadith bookmarking and Bangla chapter-title localization/search into `src/views/HadithView.tsx`, added the **Saved Hadiths** section in `src/views/StudyView.tsx` linked via `src/App.tsx`, and added bilingual strings and styles in `src/i18n/translations.ts` & `css/style.css`, verified in `src/tests/hadithView.test.tsx` and `src/tests/todayAndStudyView.test.tsx`.

## Step 9C — Device-Local BYOK Gemini AI Assistant Service (2026-11-29)
- Added `src/services/aiAssistant.ts` (device-local `noorsakinah_ai_prefs_v1` preference helpers, key-free `buildGeminiGenerateUrl` with `x-goog-api-key` header auth, defensive `parseAiResponsePayload` validating Quran/Hadith citations and sanitizing HTML, and `askIslamicAssistant`), verified in `src/tests/aiAssistant.test.ts`.

## Step 9D — AI Study Assistant Drawer, BYOK Settings Panel & App Wiring (2026-11-29)
- Built `src/components/AiAssistantDrawer.tsx` with clickable Quran/Hadith citation jump-links, wired header trigger and device-local BYOK Settings panel in `src/App.tsx` with EN/BN keys (`src/i18n/translations.ts`) and token styles (`css/style.css`), verified in `src/tests/aiAssistantDrawer.test.tsx`.


## Step 10A — Offline-First Daily Content & Tasbih Service (2026-11-29)
- Added `src/services/dailyContent.ts` (`DAILY_VERSES` + deterministic `getVerseOfTheDay`, curated `ADHKAR_ITEMS`/`getAdhkarByCategory`, `TASBIH_PRESETS`, daily-resetting `noorsakinah_tasbih_v1` storage helpers, and 6 pure Tasbih/Adhkar reducers), verified in `src/tests/dailyContent.test.ts`.


## Step 10B — Verse of the Day & Adhkar/Tasbih Cards in TodayView (2026-11-30)
- Integrated the offline **Verse of the Day** and tabbed **Adhkar & Tasbih** cards into `src/views/TodayView.tsx` backed by `src/services/dailyContent.ts`, added bilingual `en`/`bn` keys (`src/i18n/translations.ts`) and mobile-safe styles (`css/style.css`), verified in `src/tests/todayAndStudyView.test.tsx` and synced to Capacitor Android.


## Step 11A — Opt-In Local Prayer Notifications Service & Capacitor Plugin (2026-11-30)
- Installed `@capacitor/local-notifications` (`^8.3.1`), configured `LocalNotifications` in `capacitor.config.ts`, and added `src/services/prayerNotifications.ts` (opt-in `noorsakinah_prayer_notif_v1` prefs, pure `buildUpcomingPrayerNotifications`, and `createPrayerNotificationBridge` with static-web no-op fallback), verified in `src/tests/prayerNotifications.test.ts` and synced via `cap sync android`.


## Step 11B — Prayer Reminders Settings UI & Auto-Sync (2026-11-30)
- Added the opt-in **Prayer Reminders** Settings card in `src/App.tsx` backed by `src/services/prayerNotifications.ts` with automatic month-boundary re-sync across reminder prefs, language, and `TodayView` city/school changes (`src/views/TodayView.tsx`), bilingual EN/BN keys (`src/i18n/translations.ts`), token styles (`css/style.css`), and `src/tests/prayerNotificationsUi.test.tsx`.


## Step 12 — Android APK Splash Diet, Open Issues Polish & v1.0.0 Release Prep (2026-11-30)
- Replaced the 26 redundant Android `splash.png` assets with a compact `<layer-list>` `drawable/splash.xml` (`#07251E` + centered `@mipmap/ic_launcher`), gated `TodayView`'s `Cached offline` badge on `!prayerLoading && prayerFromCache`, updated `hadithRegistry.ts` `"of the"` normalization with test coverage, mocked `/calendarByCity/` in `app.test.tsx`, and bumped `package.json` to `1.0.0`.

## Step 13A — Prayer Reminders Enable Fix, TodayView Date Header & StudyView Pack Card Removal (2026-11-30)
- Added `checkPermissions()` pre-check and `Capacitor.Plugins.LocalNotifications` fallback in `src/services/prayerNotifications.ts` plus `notifEnableFailed` error alert in `src/App.tsx`, polished `TodayView` header with localized weekday + Gregorian date alongside Hijri date (removing `Karachi (18°)`), and removed the Offline Content Packs UI from `src/views/StudyView.tsx` while keeping background IndexedDB caching active.

## Step 13B — Automatic Gemini Model Discovery & 3-Tier BYOK Picker (2026-11-30)
- Added `GET /v1beta/models` BYOK discovery (`discoverAvailableGeminiModels`), text-generation filtering & Best/Medium/Fast categorization (`categorizeGeminiModels`), and `formatAiModelLabel` in `src/services/aiAssistant.ts`, wired auto-discovery + Refresh Models + `.ai-tier-grid` picker in `src/App.tsx`, `AiAssistantDrawer.tsx`, `src/i18n/translations.ts`, and `css/style.css`, and updated `aiAssistant.test.ts` and `aiAssistantDrawer.test.tsx`.

## Step 13C — Prayer Notification Permission Timeout Guard & Loading State (2026-11-30)
- Added `withTimeout(..., permissionTimeoutMs = 4000)` around `checkPermissions()` / `requestPermissions()` in `src/services/prayerNotifications.ts` so hanging native permission prompts resolve to `'unsupported'`, added `notifEnabling` disabled state on **Enable Reminders** in `src/App.tsx`, and added timeout unit tests in `src/tests/prayerNotifications.test.ts`.
- Step 13C (AI): Restricted `categorizeGeminiModels()` and `DEFAULT_TIERED_MODELS` in `src/services/aiAssistant.ts` to Free-Tier-compatible Gemini Flash/Flash-Lite text models (`gemini-3.8-flash` / `gemini-3.6-flash` / `gemini-3.5-flash-lite`), excluding paid-only/image models (`pro`, `argon`, `carbon`, `neon`, `hydrogen`, `omni`, `image`), with updated tests in `aiAssistant.test.ts` and `aiAssistantDrawer.test.tsx`.
- CI Workflows (2026-12-11): Updated `.github/workflows/build-android.yml` and `.github/workflows/deploy-web.yml` to Node 24–compatible GitHub Action majors (`checkout@v7`, `setup-node@v6`, `setup-java@v5`, `upload-artifact@v7`, `upload-pages-artifact@v4`), wired `VITE_GOOGLE_WEB_CLIENT_ID` into Android web builds, and added optional `ANDROID_DEBUG_KEYSTORE_BASE64` restoration before APK builds.

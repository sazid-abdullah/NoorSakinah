# Decisions & Bugs

## Decisions
- **2026-11-27 — Vanilla CSS over Tailwind**: Standardized on `./css/style.css` with CSS custom properties (`:root` Cream Light and `[data-theme="dark"]` Midnight Emerald) to guarantee zero inline theme colors and full theme parity.
- **2026-11-27 — Combined Vite/Vitest Config**: Configured `vitest/config` inside `vite.config.ts` with `environment: 'jsdom'` to keep tooling minimal.
- **2026-11-27 — Strict TypeScript**: Enabled `strict`, `noUnusedLocals`, `noUnusedParameters`, and `noFallthroughCasesInSwitch` in `tsconfig.json`.
- **2026-11-28 — Lazy Firebase Splitting & WebView Redirect Guard**: `src/services/firebaseSync.ts` dynamically imports `firebase/app`, `firebase/auth`, and `firebase/firestore/lite` only when `VITE_FIREBASE_*` is configured so unconfigured builds never load Firebase chunks and every bundle chunk stays well below 500 kB; `signInWithGoogle()` uses `signInWithRedirect` + `getRedirectResult` when `isCapacitorNativeWebView()` is `true` to prevent Android WebView popup hangs.
- **2026-11-28 — Capacitor Android HTTPS-Only & Lazy Native Media Session**: Configured `capacitor.config.ts` (`androidScheme: 'https'`) and `network_security_config.xml` (`cleartextTrafficPermitted="false"`), and bridged `AudioPlayerProvider` through `src/services/nativeMediaSession.ts` so web/jsdom uses `navigator.mediaSession` with zero native plugin bundle impact while native Android WebViews dynamically import `@capgo/capacitor-media-session`.

## Known Bugs / Quirks
- **`spa5k/tafsir_api@v1.2.3` top-level JSON array payload**: Live surah endpoints (e.g., `/tafsir/{slug}/{surah}.json`) can return a top-level JSON array (`[{ surah, ayah, text }, ...]`) rather than an `{ ayahs: [...] }` wrapper, and include `\n\n` paragraph breaks; `parseTafsirEntries()` accepts top-level arrays plus `ayahs`/`tafsir` wrappers, and `stripHtmlToSafeText()` preserves `\n\n` breaks while stripping scripts, styles, and HTML tags.
- **Mobile CSS Grid Surah overflow**: Using `grid-template-columns: 1fr` on `.surah-list` allowed wide children to expand grid tracks past the viewport width on Android WebView; fixed by using `minmax(0, 1fr)`, `min-width: 0; max-width: 100%` on layout/card containers, `overflow-x: clip` on root wrappers, and explicit `min-height` on `.bottom-nav` so `.audio-player-bar` aligns cleanly above it.
- None yet. (Note: On Windows PowerShell with restricted script execution policy, invoke `npm.cmd` / `npx.cmd` instead of `npm` / `npx` `.ps1` shims.)

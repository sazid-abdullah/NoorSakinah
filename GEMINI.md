# NoorSakinah — Engineering Invariants & Rules

This file defines non-negotiable architectural and quality invariants for the **NoorSakinah** repository.

## 1. Styling & Theme Parity
- **Vanilla CSS only**: Use `./css/style.css` loaded from `index.html`.
- **No Tailwind CSS** and **no `src/index.css`**.
- **No inline theme colors** (`style={{ color: ... }}`, hardcoded hex values in TSX). Always use CSS custom properties and semantic classes.
- **Full Theme Parity**: Every UI surface must support both:
  - **Cream Light** (`:root`): `--bg: #FAF5EB`, `--card: #FFFDF8`, `--text: #082B22`, `--gold: #B88424`, `--teal: #147A6E`
  - **Midnight Emerald** (`[data-theme="dark"]`): `--bg: #07251E`, `--card: #0C342A`, `--text: #F5EFE4`, `--gold: #E2B04A`, `--teal: #24A898`

## 2. Internationalization (i18n)
- **Zero hardcoded UI strings** once the i18n layer lands (`en` / `bn`). All user-visible labels, headings, aria-labels, and messages must route through the i18n dictionary.

## 3. Sacred-Text & Islamic Data APIs
- **Quran**: `Quran Foundation` and `fawazahmed0/quran-api@1`
- **Tafsir**: `spa5k/tafsir_api@v1.2.3`
- **Quran Audio**: `EveryAyah.com`
- **Hadith**: `fawazahmed0/hadith-api@1`
- **Prayer Times**: `AlAdhan` with Hanafi `school=1` as the default

## 4. Data Integrity & Offline Storage
- **Web Crypto SHA-256 verification** is mandatory before writing downloaded sacred-text or reference payloads into IndexedDB.

## 5. Security & Authentication
- **Zero bundled AI keys**: Never commit, bundle, or expose AI/LLM API keys in client code or build artifacts.
- **Optional Firebase Auth only**: Authentication must remain strictly optional and never block core offline/local app usage (never forced login).

## 6. Verification Gate
Before considering any change complete, all three checks must pass with exit code `0`:
1. `npx tsc --noEmit`
2. `npx vitest run`
3. `npm run build`

# System Map

## Overview
NoorSakinah is a React + TypeScript + Vite web application with Vitest for unit/component testing and vanilla CSS theming.

## Current Structure
- `index.html` — Root HTML document (`title: NoorSakinah`), loads `./css/style.css` and `/src/main.tsx`.
- `css/style.css` — Vanilla CSS stylesheet defining `:root` (Cream Light) and `[data-theme="dark"]` (Midnight Emerald) design tokens and shell classes.
- `public/` — Static assets (`logo.png`, `.gitkeep`).
- `src/main.tsx` — React 19 `createRoot` entry point mounting `<App />`.
- `src/App.tsx` — Minimal placeholder application shell using CSS token classes.
- `src/tests/app.test.tsx` — Vitest + `@testing-library/react` smoke test for `<App />`.
- `vite.config.ts` — Combined Vite and Vitest (`jsdom`) configuration.
- `tsconfig.json` — Strict TypeScript configuration (`noEmit: true`).
- `GEMINI.md` — Locked engineering invariants and verification gate.

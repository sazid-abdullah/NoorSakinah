# Decisions & Bugs

## Decisions
- **2026-11-27 — Vanilla CSS over Tailwind**: Standardized on `./css/style.css` with CSS custom properties (`:root` Cream Light and `[data-theme="dark"]` Midnight Emerald) to guarantee zero inline theme colors and full theme parity.
- **2026-11-27 — Combined Vite/Vitest Config**: Configured `vitest/config` inside `vite.config.ts` with `environment: 'jsdom'` to keep tooling minimal.
- **2026-11-27 — Strict TypeScript**: Enabled `strict`, `noUnusedLocals`, `noUnusedParameters`, and `noFallthroughCasesInSwitch` in `tsconfig.json`.

## Known Bugs / Quirks
- None yet. (Note: On Windows PowerShell with restricted script execution policy, invoke `npm.cmd` / `npx.cmd` instead of `npm` / `npx` `.ps1` shims.)

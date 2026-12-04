# 🔐 VAULT DIAL

> **A tactile 45-second daily 4-tumbler brass safe-cracking deduction game built natively for Reddit Devvit Web.**

![VAULT DIAL Cover](./docs/vault_dial_cover.png)

- **Standalone Live Preview (GitHub Pages):** [https://ngominhtam1998.github.io/vault-dial/](https://ngominhtam1998.github.io/vault-dial/)
- **Primary Platform:** Reddit Devvit Web (`@devvit/web@0.15.6` · Express + Redis + Scheduler + Moderator Menu)
- **License:** MIT

---

## Why VAULT DIAL?

Inspired by 1960s Swiss Bank Ateliers and precision horological safe dials, **VAULT DIAL** delivers an instant-hook daily deduction ritual crafted specifically for Reddit feeds:

- **Zero Instructions Needed:** Spin **4 tactile brass tumblers** (`I`–`IV`) across **6 colorblind-safe bank symbols** (`Diamond A`, `Key B`, `Crown C`, `Gear D`, `Anchor E`, `Star F`) and pull the lever to crack the hidden combination within **6 attempts**.
- **Engraved Daily Blueprint Plaque:** Every UTC calendar day adds a unique engraved brass constraint right above the ledger (e.g., *"Exactly 2 mechanical relics (Key B or Gear D)"*, *"No two adjacent dials share the same symbol"*, *"Dial I & Dial IV lock to the same symbol"*) paired with a **live compliance lamp (`✓ Met` / `⚠ Off Plaque`)** so players immediately weave the daily twist into their opening deduction.
- **Tactile Mechanical WebAudio:** Zero-dependency procedural Web Audio synthesis produces authentic knurled brass tumbler clicks, spring-latch lever pulls, staggered jewel pin-drop chimes, and vault-bolt unlock chords (with persistent mute toggle).
- **Server-Authoritative Anti-Cheat & Reddit Community Loop:**
  - Secret combinations **never leave the Express server** until the daily vault is cracked or sealed.
  - Global daily Redis leaderboard ranked by **fewest cracks → fastest solve time**.
  - Live **Community Solve Distribution (`1..6` cracks + sealed)**, **% crack rate**, and **UTC calendar streak tracking**.
  - **1-Click Spoiler-Free Share Grid** + **1-Click "Post to Comments"** endpoint (`runAs: 'USER'`) with a server-side once-per-day anti-spam lock.
  - **Practice Endless Mode** unlocks immediately after finishing today’s daily vault.

---

## Screenshots (Headless Chrome Verified · 0 Console Errors · 0px Overflow)

| Daily Briefing Splash | Active Vault Desk (Mid-Crack) |
| :---: | :---: |
| ![Splash Screen](./docs/screenshots/splash.png) | ![Mid-Crack Desk](./docs/screenshots/desk_midcrack.png) |

| Vault Unlocked Receipt & Leaderboard | Reddit Mobile Webview (`390×700`) |
| :---: | :---: |
| ![Victory Receipt](./docs/screenshots/victory_modal.png) | ![Mobile Desk](./docs/screenshots/mobile_desk.png) |

---

## Technical Architecture

```text
src/
├── shared/
│   ├── types.ts        # Strongly-typed contracts shared by client, Express server & tests
│   ├── engine.ts       # Deterministic 365-day zero-duplicate vault schedule, 12 Brass Plaques,
│   │                   # duplicate-safe Mastermind evaluator & Knuth-style solvability solver
│   └── share.ts        # 100% spoiler-free Reddit comment scorecard generator
├── server/
│   ├── store.ts        # Redis-compatible VaultStore interface + MemoryVaultStore for tests/local dev
│   ├── app.ts          # Express API (/api/state, /api/start, /api/crack, /api/share-comment)
│   │                   # + Devvit internal hooks (/internal/menu, /internal/triggers, /internal/scheduler)
│   └── index.ts        # Production Devvit Web worker entry (@devvit/web/server + Redis + Reddit API)
└── client/
    ├── index.html      # Reddit Splash entrypoint (default & splash in devvit.json)
    ├── game.html       # Expanded Active Vault Desk entrypoint (game in devvit.json)
    ├── styles.css      # 1960s Swiss Bank Atelier brass/velvet design system (0 external fonts)
    ├── symbols.ts      # Crisp inline SVG colorblind-safe bank symbols + rotating vault door emblem
    ├── sound.ts        # Procedural WebAudio mechanical safe-tumbler sound engine
    ├── bridge.ts       # @devvit/web/client integration (requestExpandedMode, showToast, showShareSheet)
    ├── api.ts          # Live Express/Redis API client + seamless static GitHub Pages standalone engine
    └── main.ts         # Interactive Vault Controller (mouse, touch, wheel & full keyboard controls)
```

---

## Local Development, Tests & Devvit Deployment

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Full 365-Day Solvability & Server Anti-Cheat Test Suite (15/15 PASS)
```bash
npm test
```
Verifies:
- All **365 daily vaults** in 2026 (and **366** in leap year 2028) have **zero duplicate combinations**, **100% Brass Plaque compliance**, and are **deterministically solvable within `<= 6` cracks**.
- Duplicate-symbol Mastermind pin-matching edge cases.
- All 12 Brass Plaque verifiers, Par ratings, and spoiler-free share grids.
- Server-authoritative secret hiding, anti-cheat wall-clock timing, leaderboard tie-breaking, UTC streak rollover, once-per-day comment anti-spam guard, and Devvit scheduler/trigger idempotency.

### 3. Build Client & Server Production Bundles
```bash
npm run build
```

### 4. Run Local Full-Stack Express Preview
```bash
npm run dev:local
# Open http://127.0.0.1:4174/
```

### 5. Deploy to Reddit Devvit
```bash
npx devvit upload
npx devvit install r/VaultDialGame
```

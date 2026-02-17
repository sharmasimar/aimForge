# AimForge

AimForge is a browser-based aim trainer focused on fast reps, deep customization, and low-distraction UI.
It is built with vanilla TypeScript + Vite and runs entirely client-side.

## Highlights

- Multiple aim scenarios:
  - `gridshot` (large flick targets)
  - `sixshot` (higher target density)
  - `microshot` (small precision targets)
  - `spidershot` (expire-based reaction pressure)
  - `switchtrack` (moving target switching)
- Two run modes:
  - `time` mode (e.g., 15s / 30s / 60s / 120s)
  - `targets` mode (goal-based runs)
- Advanced metrics:
  - score, accuracy, CPS, peak CPS
  - average/median reaction time
  - current/best streak
  - shot map and timeline chart on results
- Local progression:
  - profile-aware leaderboard buckets
  - recent run history and summary
- Accessibility + UX controls:
  - reduced motion
  - high contrast
  - UI scale and text scale
  - custom crosshair
  - keyboard-first controls

## Tech Stack

- TypeScript (strict mode)
- Vite
- Vanilla CSS
- LocalStorage persistence (no backend required)

## Project Structure

```txt
.
├── .github/workflows/ci.yml
├── index.html
├── public/
├── src/
│   ├── engine/
│   │   ├── GameEngine.ts
│   │   ├── Leaderboard.ts
│   │   ├── RunHistory.ts
│   │   ├── TargetSystem.ts
│   │   └── types.ts
│   ├── ui/
│   │   └── UIManager.ts
│   ├── main.ts
│   └── style.css
├── package.json
└── tsconfig.json
```

## Getting Started

### Prerequisites

- Node.js 20+
- npm 10+

You can use `.nvmrc`:

```bash
nvm use
```

### Install

```bash
npm install
```

### Run Dev Server

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

### Production Build

```bash
npm run build
```

### Preview Production Build

```bash
npm run preview
```

## Controls

- `Enter` on menu: start run
- `R`: restart run
- `Space` or `Enter` in-run: stop run
- `S`: open/close settings
- `Esc`: back / close settings / stop run

## Settings You Can Tune

- Scenario preset
- Session mode (time/targets)
- Duration / target goal
- Target size / active count / lifetime
- Moving targets + speed
- Spawn padding
- Miss penalty
- Reaction-weighted scoring
- Theme + background colors + target color
- Crosshair toggle + size + thickness + color
- UI scale + text scale
- High contrast + reduced motion
- Hit/miss sound toggles + volume

## Persistence (LocalStorage)

AimForge stores local data for convenience:

- `aimforge_settings_v4` (game settings)
- `aimforge_preferences_v4` (UI/accessibility/audio preferences)
- `aimforge_leaderboard_v3` (leaderboards)
- `aimforge_run_history_v2` (recent run summaries)
- `aimforge_last_run_v2` (last run timeline/shot map)

No data is sent to any server by default.

## CI

GitHub Actions workflow (`.github/workflows/ci.yml`) runs on pushes/PRs to `main`:

- `npm ci`
- `npm run build`

## GitHub-Friendly Defaults Included

- `.gitignore` for Node/Vite artifacts and local env files
- `.gitattributes` for consistent line endings and binary handling
- `.editorconfig` for formatting consistency
- `.nvmrc` for Node version alignment

## Contributing

1. Create a branch
2. Make focused changes
3. Run `npm run build`
4. Open a PR

## License

No license file is currently included.
If you plan to open-source publicly, add one (for example MIT) before broad distribution.

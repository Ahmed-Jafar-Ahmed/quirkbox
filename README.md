# Quirkbox

Endless puzzles with hidden rules, inspired by ARC-AGI. Nothing explains the rules: you poke at the world and work them out. It runs fully offline once it has loaded.

## Game families

- **Discover**: a grid world where the rules are secret. Controls may be mirrored or rotated. You might slide like on ice, hop, or tilt the whole world. There can be blocks to push (or only pull), portals, color gates, pressure plates, pits, wrap-around edges, twin avatars, or bots that copy you. Goals vary too: reach the exit, collect gems, cover targets, paint every tile, or steer the bot.
- **Pattern**: ARC-style. Study three input → output examples, infer the transformation (20 transforms, sometimes chained), then paint the answer.
- **Flash**: a pattern flashes briefly. Rebuild it from memory, sometimes mirrored, rotated, inverted or with colors swapped.

## How new games appear without code changes

Every puzzle is generated from a **seed**. The Discover generator randomly mixes independent rule switches, builds a level, and runs a BFS solver on it. It keeps the level only if it's solvable, has a reasonable optimal length, and actually *uses* every rule it includes. Pattern and Flash puzzles chain random transforms on random inputs. The same seed always gives the same puzzle, so codes like `D4-K3F9QX` can be shared, and the Daily puzzle is the same for everyone with no server.

Difficulty adapts: 2+ stars levels you up, and skipping or failing levels you down.

## Run it

```bash
npm install
npm run dev        # development server
npm test           # generator tests (solvability, determinism, variety)
npm run build      # production build in dist/ (with offline service worker)
npm run preview    # serve the production build at localhost:4173
```

## Play offline on your phone

Service workers need HTTPS, so host `dist/` once on any static host (GitHub Pages, Netlify, Cloudflare Pages). Then open it on your phone and add it to your home screen. After the first load it works with no connection. Links like `https://your-host/#D8-SAAAA5` open a specific puzzle.

## Issue agent

Two GitHub Actions run Claude on this repo's issues:

1. **Triage** (`claude-triage.yml`) runs on every new issue, plus a daily sweep. Claude reads the code, scopes the issue, and posts a comment with a verdict, a plan, a size estimate and risks. It labels the issue `triage:feasible`, `triage:needs-info` or `triage:not-feasible`. It can only read code and comment on or label issues.
2. **Implement** (`claude-implement.yml`) runs only when **the repo owner** adds the `approved` label. Claude builds the change on a `claude/…` branch, runs `npm test` and `npm run build`, and opens a pull request. It never merges. `ci.yml` runs the tests on the PR, and merging to `main` deploys it.

To re-triage an issue after it gets more details, remove its `triage:*` label; the daily sweep picks it up again. You can also run the sweep from the Actions tab.

Setup: install the Claude GitHub app on the repo, and add either an `ANTHROPIC_API_KEY` or a `CLAUDE_CODE_OAUTH_TOKEN` repository secret.

## Adding a new rule

- Discover: add a switch to `Rules` in `src/games/discover/engine.ts`, handle it in `step()`, and let `pickRules()`/`build()` in `generator.ts` place it. Add its name to `DISCOVER_RULES`. The solver and the "must use every rule" check automatically keep levels fair.
- Pattern: add a `Transform` to `PRIMARY` in `src/games/pattern/transforms.ts`.

# Pit Wall Lab

An unofficial Formula 1 data hub: results, race charts, tyre strategy, pit stops, race control, standings, driver and team pages for every
session since 2023, plus the **Telemetry Lab**, which works out each car's power and drag area from speed alone and tests whether the battery
ran out on the straights ("clipping").

Data comes from [OpenF1](https://openf1.org). A scheduled GitHub Action fetches each finished session once, runs the analysis, and publishes
compact JSON with the site on GitHub Pages. There's no server, it's free to host, and pages keep working while a session is live (when
OpenF1 blocks free access). The Telemetry Lab still loads any lap live from OpenF1.

## Social kit (Instagram)

`#/social` on the site (linked in the footer) turns any processed qualifying, sprint or race session into a ready-to-post Instagram
carousel: 1080×1350 slides drawn on canvas (cover, clipping/slowing leaderboard, pole-lap speed trace, same track vs the previous season,
an engineering explainer; for races, top ten, tyre strategy and key numbers) plus a caption with the OpenF1 credit and hashtags. Add your
handle once and it's printed on every slide. Slides use only our own charts and text: no logos or photos. Check numbers before posting.

## Analysis by era

- **2023–2025:** power, drag and clipping figures. On qualifying pages one drag area is fitted across every driver's lap, so drivers are
  compared on the same drag.
- **2026:** almost every car loses power gradually on almost every straight, which speed data can't separate from drag. The main measure
  is **slowing at full throttle**: seconds per lap spent losing speed on a straight with the pedal flat, which needs no drag estimate. Any
  lap (or session) with more than 1 s of it has its drag area and kW figures marked uncertain.
- Flat-out curves (turning radius under 1.5 km, from car positions) are left out of the fit at every track.

## Hub data pipeline

`scripts/build-data.ts` (run by `.github/workflows/deploy.yml` every 3 hours, or on demand from the Actions tab):

- fetches every finished session not yet processed, newest first, within a time budget (default 45 minutes); a full backfill of 2023–2026
  takes several runs;
- writes `index.json` (calendar, winners, poles), one file per session, and `season.json` per year (standings, per-driver roll-up);
- runs the clipping analysis on every driver's fastest qualifying and sprint-qualifying lap, using air density from the session's weather;
- saves everything as a single commit on the `data` branch (history isn't kept, so the repo doesn't grow), then rebuilds and deploys.

To build data locally (it goes into `public/data/`, which the dev server serves):

```bash
npx vite-node scripts/build-data.ts -- --out public/data --years 2026-2026 --budget 15
```

## How it works (short version)

On a straight at full throttle the power balance is

```
P = m·a·v + ½·ρ·C_dA·v³
```

Speed `v` comes from telemetry; acceleration `a` is its smoothed rate of change. Each straight gets its own power level `P`, the whole lap shares
one drag area `C_dA`, and both come from least squares over samples above 180 km/h. With drag fixed, each straight's power in its second half is
compared with its first half. A drop of more than a quarter of the season's MGU-K power counts as clipping. The **How it works** tab has the
full method, its known failure case, and a simulator that shows the method recovering answers that are known exactly.

Each lap also gets a reliability check on the drag area: every long straight is fitted on its own and they must agree within 25%. If they don't (common with 2026 energy management), the drag area is shown as uncertain and its power figures as rough. You can set a drag area under Advanced settings to fit power only.

Battery charge is never measured, only inferred.

## Project layout

```
ers_lab/            Python reference package: simulator, engine, CSV reader
tests/              pytest suite for ers_lab
tests/ts/           Vitest: engine parity, CSV parser, URL hash
scripts/            make_fixtures.py (golden fixtures), real_check.ts (real-lap check)
fixtures/           golden JSON from the Python package (simulated 2025/2026 laps, seed 7)
src/engine/         TypeScript engine: line-for-line port of ers_lab (identical numbers)
src/data/           OpenF1 client (throttled queue, retries), IndexedDB cache, lap loading
src/config/         regs.ts (car parameters per season), corners.ts (corner names)
src/charts/         canvas charts with hover tooltips
src/ui/             Telemetry Lab and How it works components
src/hub/            hub data types, transforms, loader, router and pages
scripts/build-data.ts  precomputes hub data from OpenF1
.github/workflows/  test → build → deploy to GitHub Pages
```

## Run locally

Needs Node 20+ and Python 3.9+.

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173.

Tests:

```bash
python -m pytest -q
```

```bash
npm test
```

`npm test` includes the parity test: the TypeScript engine has to reproduce `fixtures/*.json`, generated by the Python package, to 6 significant
figures. It currently matches exactly. If you change the engine, change **both** `ers_lab/engine.py` and `src/engine/`, then regenerate the
fixtures:

```bash
python scripts/make_fixtures.py
```

Check a real lap from the command line (Node needs a direct connection to api.openf1.org):

```bash
npx vite-node scripts/real_check.ts 2025-monza-q-1 2026-monza-q-10
```

## Deploy (GitHub Pages)

1. In the repo on GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions** (one time).
2. Push to `main`. `.github/workflows/deploy.yml` runs the Python and TypeScript tests, checks the fixtures are current, builds, and
   publishes. The site appears at `https://<user>.github.io/<repo>/`.

Pull requests run the tests and build, but don't deploy.

## Updating car parameters (`src/config/regs.ts`)

Each season has three values:

| Value | Used for |
|---|---|
| `mass_kg` | Directly in the power balance; every power figure scales with it. The car's mass on the lap: regulation minimum (car + driver) plus fuel. |
| `mguk_kw` | Sets the default clipping threshold (25%) and the "low power throughout" note (50%). |
| `harvest_mj` | Shown for context only. |

The values shipped are **placeholders** with `TODO(FIA)` markers and `source: null`. To fill one in:

```ts
mguk_kw: { value: 350, source: 'FIA 2026 F1 Technical Regulations, Issue N, Art. X.Y', verified: true },
```

Once all three values for a season have `verified: true`, the "unverified car parameters" badge goes away for that season. Seasons not
listed fall back to the nearest one.

## Adding corner names (`src/config/corners.ts`)

OpenF1 has no corner names, so straights are named from a small table keyed by OpenF1's `circuit_key`. Each corner has `frac`, where braking
for it starts as a share of lap distance. Only Monza is filled in; other tracks fall back to "Straight 1 · 0.9 km". To add a track, load a
lap, read each braking zone's position from the braking-zones table, divide by the lap length, and add the names.

## Data, limits and licence

- **OpenF1 free tier:** historical data since 2023, 3 requests/second and 30/minute, no key. The app sends every request through one
  throttled queue and caches responses in IndexedDB, so repeat views are free. One lap costs about 4 requests.
- **Live sessions:** while any F1 session is running, OpenF1 refuses all free requests, past seasons included (HTTP 401 with no CORS headers,
  which the browser sees as a network error). The app recognises this from a cached copy of the season's schedule and says when to try
  again. Laps already opened still work from the cache.
- **Licence:** OpenF1 data is CC BY-NC-SA 4.0 and intended for non-commercial use. This app credits OpenF1, says it's unofficial, and has no ads
  or payments. Talk to OpenF1 before changing that.
- **DRS (2025 and earlier)** lowers drag on some straights, which the single drag-area fit doesn't model. The straights table shows where DRS
  was open.

# Liftoff Lab

A rocket physics lab for middle and high school students. It runs in a browser with no internet.

## Run it

Double-click **`LiftoffLab.html`**. That one file is the whole app: copy it to a USB stick, a shared drive or any computer.
It needs a current browser with WebGL 2 (tested in Chromium, Firefox and WebKit, the engine behind Safari). It makes no
network requests and has no accounts. Progress and saved rockets stay in that browser, and rockets export to files.

## What students do

1. **Mission:** seven targets (space hop, low orbit, station delivery, high orbit, Moon flyby, Moon orbit, Moon landing),
   most with an optional return to Earth.
2. **Build:** up to 5 stages plus strap-on boosters, body and nose shapes, materials, fins, engines, nozzles, a test
   stand with the propellants real rockets use (flight-proven and experimental pairings), payloads and heat shields.
3. **Launch:** a mission control screen with countdown poll, cameras, maps, telemetry, time warp, scrubbing and abort.
4. **Report:** where it ended up, why, what to try, charts, and CSV flight data.

Also included: eight working example rockets, eight broken rockets to repair, and a Middle school / High school switch
(plain language, or equations with the student's own numbers).

Mission screen keys: `Space` pause, `N` next event, `1`-`7` cameras. Drag to orbit the camera, scroll to zoom.
Builder keys: `Ctrl+Z` undo, `Ctrl+Shift+Z` redo.

## The delta-v coach

Every edit is test-flown in the background by the same simulator that flies the launch.

- **Verdict:** works with N m/s to spare, short by N m/s, or what fails first when fuel is not the problem.
- **What your changes did:** for each edit, how much more the fuel buys, how much the mission cost moved, and the margin.
- **On every slider:** what one notch down or up would do. Click it to apply. Menus show the delta-v of each choice.
- **Fixes:** changes that were test-flown successfully before being offered.
- **Delta-v tab:** where it comes from (each burn) and where it goes (speed, gravity, drag, steering, each maneuver).

In repair jobs the answer stays hidden until Hint or a first launch. **Coach on / off** at the top turns it all off.

## Backyard lab

| Challenge | Goal | What lives here |
|---|---|---|
| Fizz rocket | Highest 2 L bottle | cola, other drinks, mints, salt, corks |
| Water rocket | Highest flight | water, oil, bike-pump air, bottles |
| Rocket candy | Land safely from exactly 500 m | sealed sugar motors, cardboard, plywood |
| Student hybrid | 10 km | wax, vegetable oil, salami, nitrous, peroxide, liquid nitrogen |
| Space egg drop | Highest survivable drop | chocolate, marshmallow, cork, padding |
| Satellite nudge | Move 100 m and stop | nitrogen, butane, steam, peroxide, cola |

Only the first two are presented as things to try for real, with safety notes. The others are simulation only, and
rocket candy uses sealed motors with no recipe or mixture control.

See `TEACHER_GUIDE.md` for lesson plans and an answer key.

## How real is it?

Real: Earth and Moon at true scale, inverse-square gravity integrated numerically (three-body on lunar trips), the 1976
US Standard Atmosphere, ideal-nozzle engine theory, the rocket equation, Mach-dependent drag, Barrowman stability,
Sutton-Graves re-entry heating, Earth's spin and cryogenic boil-off.

Simplified:

- Flight is in one plane inclined 28.5 degrees. There are no plane changes, and the Moon shares that plane.
- The rocket is a point mass. Tipping over is decided from torques, then animated.
- The Moon is placed at the ideal launch window automatically.
- Mixture curves are fits. Unusual propellant pairs are educated estimates.
- The last few kilometers of docking are a guided glide.
- Heating is convective only, at the hottest point, without detailed shield recession.
- Mass, strength and cost are scaling rules. Dollar figures are only for comparing designs.
- Preflight warnings are rules of thumb. The coach's verdict comes from a real test flight and always matches a launch.
- The shortfall is measured with borrowed fuel that weighs nothing, so adding real fuel takes somewhat more.
- The coach's search finds a complete fix for about 94% of randomly broken designs. Otherwise it says it found none.
- Backyard physics is tuned to believable ranges, not validated against measurements.

Model checked against published values (`npm test` reproduces this):

| Check | Model | Reference | Difference |
|---|---:|---:|---:|
| air density, sea level | 1.225 | 1.225 | 0.0% |
| Apollo service engine Isp | 322.9 | 314 | 2.8% |
| circular speed at 200 km | 7788 | 7788 | 0.0% |
| delta-v to low orbit | 9133 | 9300 | 1.8% |
| density at 30 km | 0.01841 | 0.01841 | 0.0% |
| density at 50 km | 0.001027 | 0.001027 | 0.0% |
| density at 80 km | 0.00001846 | 0.00001846 | 0.0% |
| Earth to Moon, hours | 82.67 | 73 | 13.3% |
| Falcon 9 liftoff mass, t | 551.3 | 549 | 0.4% |
| Falcon 9 liftoff thrust, kN | 7381 | 7607 | 3.0% |
| first stage burn, s | 153.6 | 155 | 0.9% |
| high orbit period, hours | 23.93 | 23.934 | 0.0% |
| launch-site boost from Earth spin | 408.3 | 408 | 0.1% |
| lunar month, days | 27.28 | 27.32 | 0.1% |
| lunar return entry speed | 11000 | 11040 | 0.4% |
| Merlin 1D sea level Isp | 283.9 | 282 | 0.7% |
| Merlin 1D vacuum Isp | 314.4 | 311 | 1.1% |
| Merlin Vacuum Isp | 347.6 | 348 | 0.1% |
| Moon orbital speed | 1025 | 1022 | 0.2% |
| pressure at 11 km | 22700 | 22700 | 0.0% |
| Raptor Isp | 347.1 | 350 | 0.8% |
| RL10 Isp | 441 | 450 | 2.0% |
| RS-25 Isp | 447.8 | 452 | 0.9% |
| Shuttle solid booster Isp | 261.6 | 268 | 2.4% |
| station period, minutes | 92.82 | 92.9 | 0.1% |
| time of max-Q, s | 65.8 | 72 | 8.6% |

The two largest differences are the Earth-to-Moon coast, which uses a slightly lower-energy path than Apollo, and the
time of Max-Q.

## Change it

```
npm ci
npm test        # physics, coach, backyard lab and randomized rockets (about a minute)
npm run build   # rebuilds LiftoffLab.html
```

- `src/sim/`: physics, with no browser code
- `src/scene/`: 3D CAD and flight views
- `src/coach/`: test flights, delta-v ledger and fix search
- `src/backyard/`: the small-rocket challenges
- `src/ui/`: screens
- `src/sim/presets.js`: example rockets and repair jobs
- `src/sim/lessons.js`: every failure explanation

Liftoff Lab is not affiliated with or endorsed by NASA. It uses a mission-control style and public NASA Earth and Moon
imagery, and no NASA logos. Credits are in `THIRD_PARTY.md`.
[🚀 Live Demo - Liftoff Lab](https://debugmaster0.github.io/liftoff-lab/)
[🚀 Live Demo - Liftoff Lab](https://debugmaster0.github.io/liftoff-lab/index.html)

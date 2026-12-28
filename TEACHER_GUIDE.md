# Teacher guide

Switch **Level** at the top right to match the class. Everything needed is in `LiftoffLab.html`.

**Coach on / off** (top right) controls whether students see test-flight verdicts and suggested fixes. Turn it off for
prediction exercises or assessments.

## First ten minutes

Home > Edge of space > **See one that works** > Launch. Then ask students to break it on purpose in three different
ways and read each flight report.

## Lesson 1: Forces and stability (middle school, 45 min)

- Repair jobs **Couch potato** and **Flip-flop**.
- Ask: What two forces decide whether it leaves the pad? Where must the center of mass be, compared with the center of
  pressure?
- Answer: thrust must exceed weight. The center of mass must be nose-ward of the center of pressure, or the engines
  must gimbal.

## Lesson 2: Combustion and nozzles (middle or high school, 45 min)

- Repair jobs **The wet match** and **Too much bell**.
- Experiment: on **Kestrel**, stage 1, record Isp at sea level and in space for several expansion ratios.

| Expansion | Sea-level Isp | Vacuum Isp | Flight result |
|---:|---:|---:|---|
| 8 | 285 | 300 | works |
| 16 | 284 | 315 | works |
| 30 | 269 | 326 | flow separation |
| 50 | 238 | 334 | nozzles no longer fit |

- Answer: bigger bells help in vacuum and hurt in thick air, which is one reason rockets have stages.

## Lesson 3: The rocket equation (high school, 60 min)

- Repair job **Almost orbit**.
- Experiment: how much cargo can **Kestrel** take to low orbit before it fails?
- Answer: about 2,750 kg, out of a rocket of about 106 tonnes. Have students calculate one stage's delta-v by hand and
  compare it with the inspector.

## Lesson 4: Orbits and rendezvous (high school, 60 min)

- Repair job **One match left**, then the **Packmule** example.
- Experiment: change only the launch window and record the time of docking.

| Station ahead by | 0° | 20° | 45° | 90° | 180° | 270° | 355° |
|---|---:|---:|---:|---:|---:|---:|---:|
| Hours to dock | 2.7 | 5.1 | 8.1 | 13.7 | 24.5 | 35.5 | 2.1 |

- Answer: the lower orbit is only slightly faster, so closing a large angle takes many laps. With batteries (10 hours),
  many windows fail.

## Lesson 5: Energy and re-entry (high school, 60 min)

- Repair job **Toasted**, then the **Nightingale** example.
- Experiment: find the re-entry corridor by changing **Entry angle adjustment**.
- Answer: from about -0.5° to +1.75°. Flatter skips back to space, steeper crushes the crew. Try each heat shield and
  explain which limit it hit: peak heat rate or total heat.

## Backyard lessons (30 min each)

- **Water rocket:** change only the fill level and plot height. Expect a peak at about a quarter to a third full.
  Ask why both empty and full do badly. (No mass to throw, or no compressed air to throw it.)
- **Fizz rocket:** test drink, temperature and number of mints one at a time. This is a clean controlled-variable lab.
- **Space egg drop:** find which limit ends each design, heat or impact. Explain why blunt beats pointy.
- **Satellite nudge:** hit 100 m and stop, then do it again with less propellant. (Push shorter, coast longer.)
- For real launches use only the fizz and water rockets, outdoors, with safety glasses, distance and an adult.

## What changes delta-v? (high school, 30 min)

Open **Kestrel**. Predict, then check in the **Delta-v** tab: what is 100 kg worth on stage 1, on stage 2, and in the
payload? Then change stage 2 engine size and explain why the fuel can buy less while the margin improves. (A bigger
engine is heavier, but it cuts gravity and steering losses.)

## Capstone

Land a robot on the Moon for the least money, or with the most cargo. Students hand in the exported rocket file, the
flight CSV, and three sentences on the trade-off they made.

## Practical notes

- Flights replay in about 1.5 to 6 minutes on Auto time. **Report** skips straight to the result.
- Sound and spoken callouts have separate buttons. Captions are always shown.
- Saved rockets are per browser. On shared or locked-down computers, use **Save / open > Export file**.
- The simulator is deterministic: the same file always gives the same flight, which makes grading repeatable.

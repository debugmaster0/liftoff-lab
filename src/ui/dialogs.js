import { store } from './store.js';
import { sanitize } from '../sim/design.js';
import { esc, el, toast } from './dom.js';

export function modal(html, cls = '') {
  const d = el(`<dialog class="modal ${cls}"><button class="modal-x" data-close aria-label="Close">×</button>${html}</dialog>`);
  document.body.append(d);
  d.addEventListener('click', (e) => {
    if (e.target === d || e.target.closest('[data-close]')) d.close();
  });
  d.addEventListener('close', () => d.remove());
  d.showModal();
  d.scrollTop = 0;
  return d;
}

const CONCEPTS = [
  ['Thrust', 'A rocket throws gas out the back and gets pushed forward. It needs nothing to push against, so it works in empty space.', 'F = ṁ·vₑ + (pₑ − pₐ)·Aₑ'],
  ['Thrust-to-weight', 'To leave the pad, the push must beat the weight. 1.2 to 1.7 is a good range.', 'a = T/m − g'],
  ['Delta-v', 'Your budget for changing speed. Every destination has a price. If you run out, you stop where you are.', 'Δv = vₑ · ln(m₀/m₁)'],
  ['Specific impulse (Isp)', 'Gas mileage for rockets. Light, hot exhaust moves fastest, which is why hydrogen is so efficient.', 'Isp = vₑ / g₀'],
  ['Delta-v losses', 'Not all of it becomes speed. Gravity, air and steering each take a cut, and the amount depends on your design.', 'Δv = Δv_speed + ∫g·sin γ dt + ∫D/m dt + steering'],
  ['Staging', 'Empty tanks are dead weight. Drop them and the remaining fuel has much less to push.', 'Δv = Δv₁ + Δv₂ + …'],
  ['Mixture ratio', 'Fire needs fuel and oxidizer in the right amounts. The most efficient mix is a little fuel-rich.', 'O/F = ṁ_ox / ṁ_fuel'],
  ['Nozzles', 'A bell turns hot pressure into speed. Big bells suit space. In thick air they tear themselves apart.', 'ε = Aₑ / A*'],
  ['Stability', 'The center of mass must be ahead of the center of pressure, like a dart. Otherwise the engines must steer constantly.', 'margin = (x_cp − x_cg) / D'],
  ['Max-Q', 'The moment air pushes hardest: fast enough to matter, low enough that air is still thick.', 'q = ½ρv²'],
  ['Orbit', 'Falling around the planet. Go sideways at 7.8 km/s and the ground curves away as fast as you fall.', 'v = √(GM/r)'],
  ['Changing orbits', 'Speed up to raise the far side of your orbit. Burn again there to round it out.', 'v² = GM(2/r − 1/a)'],
  ['Catching a station', 'Lower orbits go around quicker. Wait below and behind, then climb at the right moment.', 'T = 2π√(a³/GM)'],
  ['Going to the Moon', 'Aim ahead of it. Brake to be captured. Landing takes fuel because there is no air.', 'r(t): three-body gravity, integrated numerically'],
  ['Re-entry heat', 'All that orbital energy turns to heat. Blunt shapes keep it away, and shields have both a temperature limit and a total limit.', 'q̇ = k·√(ρ/rₙ)·v³'],
];

const SIMPLE = [
  'Flights happen in one flat plane tilted 28.5°, so there are no plane changes, and the Moon orbits in that same plane.',
  'The rocket is a point mass. Flipping is decided from torque (fins, gimbal, wind), then animated.',
  'Mixture curves are fitted to real propellant data rather than solved as chemistry. Unusual pairs are estimates.',
  'Heating uses the Sutton–Graves formula for the hottest point. Radiation heating and detailed shield recession are left out.',
  'The coach’s shortfall is measured by letting a test rocket borrow fuel that weighs nothing, so adding real fuel takes somewhat more.',
  'Backyard lab motors, bottles, fizz and kitchen shields are simplified models tuned to believable ranges.',
  'The autopilot flies the maneuvers, and docking’s last few kilometers are a guided glide.',
  'Structures, masses and costs are simple scaling rules. They are good for comparing designs, not for building one.',
];

export function openGuide() {
  modal(`
    <h2>How rockets work</h2>
    <p>Everything below is running inside the simulator. Change a design and watch which idea bites.</p>
    <ol class="steps"><li>Pick a target in <b>Mission plan</b>.</li><li>Build each part. Watch delta-v, thrust and stability.</li><li>Read the coach: what your change did, and what would fix it. Red marks never stop a launch.</li><li>Read the flight report, fix one thing and fly again.</li></ol>
    <div class="concepts">${CONCEPTS.map(([t, d, eq]) => `<article><h3>${t}</h3><p>${d}</p>${store.level === 'high' ? `<code>${esc(eq)}</code>` : ''}</article>`).join('')}</div>
    <h3>What this simulator simplifies</h3>
    <p>Real scale Earth and Moon, the 1976 standard atmosphere, ideal-nozzle engines and numerically integrated gravity. The shortcuts:</p>
    <ul class="simple">${SIMPLE.map((s) => `<li>${s}</li>`).join('')}</ul>`, 'guide');
}

export function openRockets(app) {
  const d = modal(`
    <h2>Rocket files</h2>
    <p>Saved rockets stay in this browser. Export a file to hand in or share with a classmate.</p>
    <div class="file-actions"><button class="btn primary" data-save>Save current rocket</button><button class="btn" data-export>Export file</button><label class="btn">Import file<input type="file" accept=".json,application/json" hidden data-import></label></div>
    <ul class="saved"></ul>`, 'files');
  const list = () => {
    d.querySelector('.saved').innerHTML = store.rockets.length
      ? store.rockets.map((r, i) => `<li><button class="saved-open" data-open="${i}"><b>${esc(r?.name ?? 'Rocket')}</b></button><button class="linkish" data-delete="${i}">Delete</button></li>`).join('')
      : '<li class="empty">Nothing saved yet.</li>';
  };
  list();
  const open = (raw) => {
    try {
      app.open(sanitize(raw));
      d.close();
    } catch {
      toast('That is not a Liftoff Lab rocket file.');
    }
  };
  d.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.save !== undefined) {
      toast(store.saveRocket() ? `Saved “${store.design.name}”.` : 'This browser blocks storage. Use Export file.');
      list();
    }
    if (t.dataset.export !== undefined) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(store.design, null, 2)], { type: 'application/json' }));
      a.download = `${store.design.name.replace(/[^\w-]+/g, '-') || 'rocket'}.rocket.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    if (t.dataset.open) open(structuredClone(store.rockets[+t.dataset.open]));
    if (t.dataset.delete) {
      store.rockets.splice(+t.dataset.delete, 1);
      store.persist();
      list();
    }
  });
  d.querySelector('[data-import]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 200000) throw new Error('too large');
      open(JSON.parse(await file.text()));
    } catch {
      toast('Could not read that file.');
    }
  });
}

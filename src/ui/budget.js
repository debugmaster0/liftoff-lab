import { fullState, deltaV } from '../sim/vehicle.js';
import { store } from './store.js';
import { esc, num, mass } from './dom.js';
import { segColor } from './charts.js';

const total = (budget) => budget.reduce((sum, s) => sum + s.dv, 0);

// What trimming 100 kg from each part would buy. This is why upper stages matter so much.
function worthOf100kg(v) {
  const base = total(v.budget);
  const out = {};
  const trial = (changed) => total(deltaV(changed, fullState(changed))) - base;
  v.stages.forEach((s, i) => {
    const stages = v.stages.slice();
    stages[i] = { ...s, dry: Math.max(1, s.dry - 100) };
    out[i] = trial({ ...v, stages });
  });
  if (v.boosters) out.boosters = trial({ ...v, boosters: { ...v.boosters, dry: Math.max(1, v.boosters.dry - 100 / v.boosters.count) } });
  out.payload = trial({ ...v, payload: { ...v.payload, mass: Math.max(1, v.payload.mass - 100) } });
  return out;
}

export function spendRows(report) {
  const max = Math.max(...report.spends.map((r) => Math.abs(r.dv)), 1);
  return `<ul class="spends">${report.spends.map((r) => `
    <li class="${r.loss ? 'loss' : ''}"><span class="spend-name">${esc(r.label)}</span>
      <span class="spend-track"><i style="width:${(Math.abs(r.dv) / max) * 100}%"></i></span>
      <b>${num(r.dv)}</b><small>${esc(r.tip)}</small></li>`).join('')}</ul>`;
}

export function budgetView(v, report, secret) {
  const have = total(v.budget);
  const worth = worthOf100kg(v);
  const high = store.level === 'high';
  const measured = report?.measured && !secret;
  const margin = report ? have - report.need : 0;
  const shown = new Set();
  const rows = v.budget.map((s) => {
    const first = !shown.has(s.id);
    shown.add(s.id);
    const left = s.m0 - s.burned;
    return `<tr>
      <th><button data-select="${s.id === 'boosters' ? 'boosters' : s.id === 'payload' ? 'payload' : `stage:${s.id}`}"><i style="background:${segColor(s.id)}"></i>${esc(s.label)}</button></th>
      <td>${num(s.ve)}</td><td>${mass(s.m0)}</td><td>${mass(left)}</td><td>${(s.m0 / left).toFixed(2)}×</td>
      <td class="total">${num(s.dv)}</td><td>${first && worth[s.id] !== undefined && s.id !== 'payload' ? `+${num(worth[s.id], worth[s.id] < 10 ? 1 : 0)}` : ''}</td></tr>`;
  }).join('');

  return `<div class="budget">
    <div class="equation">
      <div><small>Your fuel buys</small><b>${num(have)}</b></div><span>−</span>
      <div><small>${measured ? 'This mission costs, for this rocket' : 'This mission typically costs'}</small><b>${report ? `${measured ? '' : 'about '}${num(report.need)}` : '…'}</b></div><span>=</span>
      <div class="${margin >= 0 ? 'good' : 'bad'}"><small>${margin >= 0 ? 'To spare' : 'Short by'}</small><b>${report ? num(Math.abs(margin)) : '…'}</b></div>
      <em>all in m/s</em>
    </div>
    <section>
      <h3>Where it comes from</h3>
      <p class="budget-idea">${high ? 'Δv = v<sub>e</sub> · ln(m₀ / m₁), summed over the stages. Only three things change it: exhaust speed, fueled mass and empty mass.' : 'Each burn’s delta-v depends on two things: how fast the gas leaves, and how many times lighter the rocket gets while burning.'}</p>
      <div class="table-scroll"><table class="dv-table">
        <thead><tr><th>Burn</th><th>Exhaust speed${high ? ' vₑ' : ''}</th><th>Starts at${high ? ' m₀' : ''}</th><th>Ends at${high ? ' m₁' : ''}</th><th>Times lighter</th><th>Delta-v</th><th>Removing 100 kg of empty mass</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><th><button data-select="payload">Payload</button></th><td colspan="5">Every burn has to carry it, all the way.</td><td>+${num(worth.payload, worth.payload < 10 ? 1 : 0)}</td></tr>
          <tr><th>Total</th><td colspan="4"></td><td class="total">${num(have)}</td><td></td></tr></tfoot>
      </table></div>
    </section>
    <section>
      <h3>Where it goes</h3>
      ${measured
        ? `<p class="budget-idea">Measured by flying this exact rocket. Orange rows are losses you can design away. The rest is the price of the trip.</p>${spendRows(report)}`
        : `<p class="budget-idea">${!report ? 'Test flight running…' : secret ? 'Hidden during a repair job. Press Hint to see it.' : `The test flight failed before it could be measured (${esc(report.lesson.title.toLowerCase())}). Fix that and this fills in with the real cost of your rocket.`}</p>`}
    </section>
  </div>`;
}

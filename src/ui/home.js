import { MISSIONS } from '../sim/missions.js';
import { EXAMPLES, CHALLENGES, blankRocket } from '../sim/presets.js';
import { PAYLOADS } from '../sim/parts.js';
import { store } from './store.js';
import { esc, num } from './dom.js';
import { emblem, ICON } from './icons.js';
import { BACKYARD } from '../backyard/index.js';

const stars = (n) => [0, 1, 2].map((i) => `<b class="${i < n ? 'on' : ''}">★</b>`).join('');

export function renderHome(root, app) {
  const solved = CHALLENGES.filter((c) => store.solved[c.id]).length;
  root.innerHTML = `
    <section class="home">
      <header class="hero">
        <p class="eyebrow">Rocket physics for middle and high school</p>
        <h1>Build it. Launch it.<br>Find out why it did that.</h1>
        <p class="lede">Design every stage, mix propellants, pick a heat shield, then fly with real gravity, real air and the real rocket equation. Rockets that fail teach the most.</p>
        <div class="hero-actions">
          ${store.hasWork ? `<button class="btn primary big" data-go="continue">Keep building “${esc(store.design.name)}”</button>` : ''}
          <button class="btn ${store.hasWork ? '' : 'primary'} big" data-go="blank">Start a new rocket</button>
          <button class="btn big backyard-go" data-go="backyard">Backyard lab</button>
          <button class="btn big" data-go="guide">How rockets work</button>
        </div>
      </header>

      <h2><span>Pick a target</span><small>From easiest to hardest</small></h2>
      <div class="targets">
        ${Object.entries(MISSIONS).map(([id, m]) => `
          <article class="target" data-target="${id}">
            ${emblem(id)}
            <div class="target-head"><h3>${esc(m.name)}</h3><span class="stars" aria-label="${store.badges[id] || 0} of 3 stars">${stars(store.badges[id] || 0)}</span></div>
            <p>${esc(m.goal)}</p>
            <div class="target-meta"><span>Difficulty <i class="pips">${[1, 2, 3, 4, 5, 6].map((i) => `<i class="${i <= m.level ? 'on' : ''}"></i>`).join('')}</i></span><span>about ${num(m.dv)} m/s</span></div>
            <div class="target-actions">
              <button class="btn primary" data-go="target" data-id="${id}">Design a rocket</button>
              <button class="btn" data-go="example" data-id="${EXAMPLES.find((e) => e.design().mission.target === id).id}">See one that works</button>
            </div>
          </article>`).join('')}
      </div>

      <h2><span>Backyard lab</span><small>Cola, candy, wax and chocolate. Small experiments with their own physics.</small></h2>
      <div class="lab-banner">
        ${BACKYARD.map((c) => `<button class="lab-card" data-go="backyard" data-id="${c.id}"><small>${c.real ? 'You can try this for real' : esc(c.teaches)}</small><strong>${esc(c.name)}</strong><span>${esc(c.tagline)}</span></button>`).join('')}
      </div>

      <h2><span>Repair bay</span><small>${solved} of ${CHALLENGES.length} fixed. Each rocket has one big problem.</small></h2>
      <div class="repairs">
        ${CHALLENGES.map((c) => `
          <button class="repair ${store.solved[c.id] ? 'done' : ''}" data-go="challenge" data-id="${c.id}">
            <span class="tag">${store.solved[c.id] ? '✓ Fixed' : esc(c.learn)}</span>
            <strong>${esc(c.title)}</strong><span>${esc(c.brief)}</span>
          </button>`).join('')}
      </div>

      <h2><span>Example rockets</span><small>Open one, take it apart, break it</small></h2>
      <div class="examples">
        ${EXAMPLES.map((e) => {
          const d = e.design();
          return `<button class="example" data-go="example" data-id="${e.id}">${ICON.rocket}<span><strong>${esc(d.name)}</strong><small>${esc(MISSIONS[d.mission.target].short)}${d.mission.goHome ? ' and back' : ''} · ${esc(PAYLOADS[d.payload.type].name)}</small><em>${esc(e.blurb)}</em></span></button>`;
        }).join('')}
      </div>
      <footer class="home-foot">Works offline. Rockets are saved in this browser only. Earth and Moon imagery from NASA. This is an educational simulator and is not affiliated with or endorsed by NASA.</footer>
    </section>`;

  root.onclick = (e) => {
    const b = e.target.closest('[data-go]');
    if (!b) return;
    const { go, id } = b.dataset;
    if (go === 'continue') app.build();
    if (go === 'backyard') app.backyard(id);
    if (go === 'guide') app.guide();
    if (go === 'blank') app.open(blankRocket(), { sel: 'stage:0' });
    if (go === 'example') app.open(EXAMPLES.find((x) => x.id === id).design());
    if (go === 'challenge') app.open(CHALLENGES.find((x) => x.id === id).design(), { challenge: id });
    if (go === 'target') app.open(starterFor(id), { sel: 'mission' });
  };
}

// A starting point that flies, but usually needs work to reach the target.
function starterFor(target) {
  if (target === 'hop') return blankRocket();
  const far = target !== 'leo' && target !== 'station';
  const d = EXAMPLES.find((e) => e.id === (far ? 'packmule' : 'kestrel')).design();
  d.name = `My ${MISSIONS[target].short.toLowerCase()} rocket`;
  d.mission.target = target;
  d.mission.goHome = false;
  Object.assign(d.payload, { type: 'sat', cargo: 300, sm: 0, shield: 'none', chute: false, dock: false });
  return d;
}

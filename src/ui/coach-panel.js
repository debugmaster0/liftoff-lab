import { esc, num } from './dom.js';
import { store } from './store.js';

export const signed = (x) => `${Math.round(x) > 0 ? '+' : Math.round(x) < 0 ? '−' : '±'}${num(Math.abs(Math.round(x)))}`;
const tone = (x) => (x >= 1 ? 'up' : x <= -1 ? 'down' : '');

// The one-line answer shown above the bar and at the top of the coach.
export function verdict(report, secret = false) {
  if (!report) return { cls: 'wait', icon: '…', title: 'Test flight running', text: '' };
  if (report.status === 'ok') return { cls: 'good', icon: '✓', title: 'This design works', text: `${num(Math.max(0, report.margin))} m/s to spare` };
  if (secret) return { cls: 'bad', icon: '✕', title: 'Test flight failed', text: 'Launch it to see why, or press Hint' };
  if (report.status === 'short') {
    return report.measured
      ? { cls: 'bad', icon: '✕', title: `Short by ${num(report.short)} m/s`, text: 'It runs out of fuel' }
      : { cls: 'bad', icon: '✕', title: report.lesson.title, text: `At least ${num(report.short)} m/s short` };
  }
  const enough = report.margin >= 0;
  return { cls: 'bad', icon: '✕', title: report.lesson.title, text: enough ? 'Delta-v is not the problem. Fix this first.' : 'Fix this first. More fuel will not help yet.' };
}

export function coachPanel({ report, fixes, changes, secret, stale }) {
  const v = verdict(report, secret);
  let html = `<div class="verdict ${v.cls} ${stale ? 'stale' : ''}"><b>${v.icon}</b><div><strong>${esc(v.title)}</strong><span>${esc(v.text)}</span></div></div>`;
  if (report && report.status !== 'ok' && !secret) {
    html += `<p class="coach-why">${esc(report.lesson.why)}${store.level === 'high' && report.lesson.deep ? ` <i>${esc(report.lesson.deep)}</i>` : ''}</p>`;
    if (report.next) html += `<p class="coach-next"><b>Also waiting after that:</b> ${esc(report.next.title)}.</p>`;

    if (!fixes) {
      html += '<p class="coach-wait">Test-flying possible fixes…</p>';
    } else if (fixes.singles.length) {
      html += `<h4>${fixes.singles.length > 1 ? 'Any one of these fixes it' : 'This fixes it'}</h4><ul class="fixes">${fixes.singles.map((s, i) => `<li><button data-apply="single:${i}"><span>${esc(s.text)}</span>${Math.abs(s.gain) >= 1 ? `<em class="${tone(s.gain)}">${signed(s.gain)} m/s</em>` : ''}</button></li>`).join('')}</ul>`;
    } else if (fixes.plan.length) {
      html += `<h4>${fixes.solved ? `It takes ${fixes.plan.length} changes, in order` : 'No complete fix found. These get closer'}</h4><ol class="fixes plan">${fixes.plan.map((s, i) => `<li><button data-apply="plan:${i}" title="Apply the steps up to here"><b>${i + 1}</b><span>${esc(s.text)}<small>fixes: ${esc((s.was || 'the next problem').toLowerCase())}</small></span>${Math.abs(s.gain) >= 1 ? `<em class="${tone(s.gain)}">${signed(s.gain)} m/s</em>` : ''}</button></li>`).join('')}</ol>`;
    } else {
      html += '<p class="coach-wait">No single part fixes this. Try a smaller payload or an easier target.</p>';
    }
  }
  if (changes.length) {
    html += `<h4>What your changes did <small>m/s</small></h4><ul class="changes">${changes.slice(0, 6).map((c) => `
      <li><span class="change-what">${esc(c.text)}</span>
        <span class="change-nums"><i>fuel buys <b>${signed(c.have)}</b></i>${c.need === null ? '' : `<i>mission costs <b>${signed(c.need)}</b></i><i class="${tone(c.have - c.need)}">margin <b>${signed(c.have - c.need)}</b></i>`}</span>
        ${c.note && !secret ? `<span class="change-note ${c.good ? 'up' : 'down'}">${esc(c.note)}</span>` : ''}</li>`).join('')}</ul>`;
  } else if (report) {
    html += '<p class="coach-wait">Change anything and this shows exactly what it did to your delta-v.</p>';
  }
  return html;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
export const num = (x, d = 0) => Number(x).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export function setText(node, text) {
  if (node && node.textContent !== String(text)) node.textContent = text;
}
export function mass(kg) {
  return kg >= 10000 ? `${num(kg / 1000, kg >= 1e6 ? 0 : 1)} t` : `${num(kg)} kg`;
}
export function force(n) {
  return n >= 1e6 ? `${num(n / 1e6, 2)} MN` : `${num(n / 1000)} kN`;
}
export function missionClock(t) {
  const sign = t < 0 ? '-' : '+';
  let s = Math.floor(Math.abs(t) + (t < 0 ? 0.999 : 0));
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const p = (x) => String(x).padStart(2, '0');
  return `T${sign}${d ? `${d}d ` : ''}${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}

let toastTimer = 0;
export function toast(text) {
  let t = document.querySelector('.toast');
  if (!t) {
    t = el('<div class="toast" role="status"></div>');
    document.body.append(t);
  }
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
}

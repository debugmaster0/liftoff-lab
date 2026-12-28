// Small helpers for describing controls.
export const slider = (key, label, min, max, step, unit, help, extra = {}) => ({ key, label, min, max, step, unit, help, kind: 'slider', ...extra });
export const select = (key, label, options, help, extra = {}) => ({ key, label, options, help, kind: 'select', ...extra });
export const toggle = (key, label, help, extra = {}) => ({ key, label, help, kind: 'toggle', ...extra });
export const problem = (code, title, why, fix, field = null) => ({ code, title, why, fix, field });
export const starsFor = (value, marks) => marks.filter((m) => value >= m).length;

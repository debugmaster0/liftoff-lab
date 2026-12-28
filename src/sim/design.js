import { FUELS, OXIDIZERS, bestRatio } from './propellants.js';
import { FEEDS, COOLING } from './engine.js';
import { MATERIALS, WALLS, BODIES, NOSES, PAYLOADS, ENTRY_SHAPES, SHIELDS, POWER, WINDS } from './parts.js';
import { MISSIONS } from './missions.js';

export const MAX_STAGES = 5;

export const defaultStage = () => ({
  fuel: 'rp1', ox: 'lox', mr: 2.56, d: 2.4, len: 14, body: 'straight', mat: 'al', wall: 'normal',
  n: 1, size: 900, eps: 16, feed: 'pump', cool: 'regen', gimbal: 5, ign: 2, sep: true, insul: false, fins: 0, finSize: 0.5,
});
export const defaultBoosters = () => ({
  ...defaultStage(), count: 0, fuel: 'al', ox: 'ap', mr: 2.2, d: 1.5, len: 11, size: 900, eps: 11, gimbal: 0, ign: 1,
});
export const defaultPayload = () => ({
  type: 'sat', cargo: 0, nose: 'ogive', fineness: 1.6, width: 1, fairing: true, shape: 'blunt', shield: 'none', thick: 3,
  chute: false, dock: false, legs: false, rcs: true, tower: false, power: 'solar', sm: 0, smThrust: 30,
});
export const defaultMission = () => ({
  target: 'leo', goHome: false, wind: 'breezy', turn: 1, gLimit: 4.5, entry: 0, window: 20, bucket: true,
});

export function makeDesign({ name = 'Untitled rocket', stages = [{}], boosters = {}, payload = {}, mission = {} } = {}) {
  return {
    name,
    stages: stages.map((s) => withRatio({ ...defaultStage(), ...s }, s)),
    boosters: withRatio({ ...defaultBoosters(), ...boosters }, boosters),
    payload: { ...defaultPayload(), ...payload },
    mission: { ...defaultMission(), ...mission },
  };
}
function withRatio(stage, given) {
  if (given.mr === undefined && (given.fuel || given.ox)) stage.mr = bestRatio(stage.fuel, stage.ox);
  return stage;
}

// Allowed values. The editor builds its sliders from these and imported files are checked against them.
export const LIMITS = {
  stage: { mr: [0.05, 30, 0.01], d: [0.4, 12, 0.1], len: [0.5, 60, 0.1], n: [1, 33, 1], size: [5, 9000, 5], eps: [3, 220, 1], gimbal: [0, 10, 0.5], ign: [0, 8, 1], fins: [0, 6, 1], finSize: [0.2, 1.5, 0.05], count: [0, 8, 1] },
  payload: { cargo: [0, 30000, 50], fineness: [0.5, 4, 0.1], width: [1, 2, 0.05], thick: [0.5, 12, 0.5], sm: [0, 60000, 100], smThrust: [1, 200, 1] },
  mission: { turn: [0.4, 2, 0.05], gLimit: [1.5, 12, 0.5], entry: [-4, 8, 0.25], window: [0, 355, 5] },
};
const CHOICES = {
  stage: { fuel: FUELS, ox: OXIDIZERS, body: BODIES, mat: MATERIALS, wall: WALLS, feed: FEEDS, cool: COOLING },
  payload: { type: PAYLOADS, nose: NOSES, shape: ENTRY_SHAPES, shield: SHIELDS, power: POWER },
  mission: { target: MISSIONS, wind: WINDS },
};

export function sanitize(raw, retired = []) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.stages) || !raw.stages.length) {
    throw new Error('That file is not a Liftoff Lab rocket.');
  }
  const clean = (input, base, kind) => {
    const out = { ...base };
    for (const key of Object.keys(base)) {
      const value = input?.[key];
      if (value === undefined) continue;
      const choices = CHOICES[kind][key];
      if (choices) {
        if (Object.hasOwn(choices, value)) out[key] = value;
        else retired.push(key);
      } else if (typeof base[key] === 'boolean') {
        if (typeof value === 'boolean') out[key] = value;
      } else if (Number.isFinite(value) && LIMITS[kind][key]) {
        const [lo, hi, step] = LIMITS[kind][key];
        const x = step === 1 ? Math.round(value) : value;
        out[key] = Math.min(hi, Math.max(lo, x));
      }
    }
    // A retired propellant takes its whole pair with it, back to the default that works.
    if (kind === 'stage' && (retired.includes('fuel') || retired.includes('ox'))) {
      const gone = ['fuel', 'ox'].some((key) => typeof input?.[key] === 'string' && !Object.hasOwn(CHOICES.stage[key], input[key]));
      if (gone) Object.assign(out, { fuel: base.fuel, ox: base.ox, mr: base.mr });
    }
    return out;
  };
  return {
    name: String(raw.name ?? 'Imported rocket').slice(0, 40),
    stages: raw.stages.slice(0, MAX_STAGES).map((s) => clean(s, defaultStage(), 'stage')),
    boosters: clean(raw.boosters, defaultBoosters(), 'stage'),
    payload: clean(raw.payload, defaultPayload(), 'payload'),
    mission: clean(raw.mission, defaultMission(), 'mission'),
  };
}


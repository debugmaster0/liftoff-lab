// dv = typical total delta-v in m/s, including gravity and drag losses. home = extra to come back.
export const MISSIONS = {
  hop:     { name: 'Edge of space', short: 'Space hop', level: 1, dv: 2350, home: 0, hours: 0.3, budget: 25, goal: 'Climb above 100 km, the Kármán line, and come back down.', idea: 'Reaching space is about height. Staying there is about sideways speed.' },
  leo:     { name: 'Low Earth orbit', short: 'Low orbit', level: 2, dv: 9250, home: 80, hours: 3, budget: 120, goal: 'Get into a stable orbit about 200 km up.', idea: 'An orbit is falling while moving sideways fast enough, about 7.8 km/s, to keep missing the ground.' },
  station: { name: 'Space station delivery', short: 'Station', level: 3, dv: 9250, home: 140, hours: 12, budget: 150, goal: 'Chase a station at 420 km, dock, and deliver at least 1,000 kg.', idea: 'To catch something in orbit, fly lower. A lower orbit is faster and goes around sooner.' },
  high:    { name: 'High orbit', short: 'High orbit', level: 4, dv: 12850, home: 1500, hours: 8, budget: 220, goal: 'Circle Earth at 35,786 km, where one orbit takes one day.', idea: 'A Hohmann transfer takes two burns: one to stretch the orbit and one to round it out.' },
  flyby:   { name: 'Around the Moon', short: 'Moon flyby', level: 4, dv: 12050, home: 120, hours: 84, budget: 300, goal: 'Swing behind the Moon.', idea: 'Aim where the Moon will be three days from now, not where it is today.' },
  lunar:   { name: 'Moon orbit', short: 'Moon orbit', level: 5, dv: 13050, home: 980, hours: 90, budget: 450, goal: 'Get captured into orbit around the Moon.', idea: 'Arrive too fast and the Moon cannot hold you. You must brake to be captured.' },
  landing: { name: 'Moon landing', short: 'Moon landing', level: 6, dv: 14850, home: 3550, hours: 100, budget: 900, goal: 'Touch down gently on the Moon.', idea: 'There is no air on the Moon. Parachutes are useless, so every bit of braking costs fuel.' },
};
export const isLunar = (target) => target === 'flyby' || target === 'lunar' || target === 'landing';

export function requiredDv(mission) {
  const m = MISSIONS[mission.target];
  return m.dv + (mission.goHome ? m.home : 0);
}
export function requiredHours(mission) {
  const h = MISSIONS[mission.target].hours;
  return mission.goHome && isLunar(mission.target) ? h * 1.9 : h;
}

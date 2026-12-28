const svg = (body, box = '0 0 24 24') => `<svg viewBox="${box}" aria-hidden="true">${body}</svg>`;

export const ICON = {
  rocket: svg('<path d="M12 2c3 3 4 7 4 10v5H8v-5c0-3 1-7 4-10zM8 13l-3 4v4l4-3M16 13l3 4v4l-4-3M10 20h4"/><circle cx="12" cy="10" r="1.8"/>'),
  payload: svg('<path d="M12 3l6 15H6zM5 21h14"/>'),
  stage: svg('<rect x="8" y="3" width="8" height="14"/><path d="M10 17l-1.5 4h7L14 17"/>'),
  boosters: svg('<path d="M5 8l2-4 2 4v12H5zM15 8l2-4 2 4v12h-4zM9 14h6"/>'),
  mission: svg('<circle cx="11" cy="13" r="6"/><path d="M2 18C8 21 22 12 21 5"/><circle cx="21" cy="5" r="1.5"/>'),
};

const SHAPES = {
  body: { straight: 'M12 5h16v40H12z', taper: 'M15 5h10l4 40H11z', flare: 'M13 5h14v26l5 14H8l5-14z', waist: 'M11 5h18q-9 20 0 40H11q9-20 0-40z', square: 'M11 5h18v40H11zM24 5v40', hex: 'M10 5h20v40H10zM16 5v40M24 5v40' },
  nose: { ogive: 'M11 45V32C11 18 16 9 20 4c4 5 9 14 9 28v13z', haack: 'M11 45V33C11 16 18 6 20 4c2 2 9 12 9 29v12z', cone: 'M11 45V32L20 4l9 28v13z', dome: 'M11 45V20a9 9 0 0118 0v25z', flat: 'M11 45V14h18v31z' },
  shape: { blunt: 'M5 36q15 9 30 0L25 12h-10z', sphere: 'M20 10a15 15 0 100 30 15 15 0 100-30zM5 25h30', sharp: 'M20 46l11-30-4-8H13l-4 8z' },
};
export const swatch = (set, id) => svg(`<path d="${SHAPES[set][id]}"/>`, '0 0 40 50');

// Mission emblems: Earth, the target and the path to it.
export function emblem(id) {
  const earth = '<circle cx="46" cy="70" r="24" class="e"/><path class="land" d="M34 58q8-7 14 1t-2 10-6 8-8-8zM55 72q7-2 8 3t-6 9z"/>';
  const moon = '<circle cx="164" cy="32" r="14" class="m"/><circle cx="160" cy="28" r="3" class="cr"/><circle cx="169" cy="38" r="2" class="cr"/>';
  const art = {
    hop: `${earth}<path class="p" d="M58 49q14-42 24 14"/><path class="k" d="M12 41q34-20 68 0"/>`,
    leo: `${earth}<ellipse class="p" cx="46" cy="70" rx="34" ry="34"/><circle class="s" cx="74" cy="51" r="4"/>`,
    station: `${earth}<circle class="k" cx="46" cy="70" r="42"/><path class="p" d="M70 70q8-22-4-36"/><path class="st" d="M58 26h24M64 19v14M76 19v14M70 22v8"/>`,
    high: `${earth}<ellipse class="k" cx="46" cy="70" rx="104" ry="62"/><path class="p" d="M22 70C22 30 150 20 150 70"/><circle class="s" cx="150" cy="70" r="4"/>`,
    flyby: `${earth}${moon}<path class="p" d="M62 52C100 20 190-8 186 34c-3 36-86 16-116 42"/>`,
    lunar: `${earth}${moon}<path class="p" d="M62 52q40-28 84-22"/><circle class="p" cx="164" cy="32" r="21"/>`,
    landing: `${earth}${moon}<path class="p" d="M62 52Q110 8 154 24"/><path class="flag" d="M164 18V3l10 4-10 4"/>`,
  };
  return svg(art[id], '0 0 200 116');
}

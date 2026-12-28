import { W_E, LAUNCH, RAD } from './constants.js';

const INC = LAUNCH.lat * RAD;

// The sim flies in one plane. This lays that plane on the globe, inclined 28.5 degrees through the launch site.
// `theta` is the inertial angle flown since liftoff.
export function groundPoint(theta, t) {
  const u = theta + Math.PI / 2;
  const lat = Math.asin(Math.sin(INC) * Math.sin(u)) / RAD;
  const inertial = Math.atan2(Math.cos(INC) * Math.sin(u), Math.cos(u)) / RAD;
  let lon = inertial - 90 + LAUNCH.lon - (W_E * t) / RAD;
  lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  return { lat, lon };
}

export function placeName(lat, lon, downrange = Infinity) {
  if (downrange < 3000) return 'right at the launch site';
  if (downrange < 300000) return 'in the Atlantic, just off the Florida coast';
  if (lon > -84 && lon < -17 && lat > 8) return 'in the North Atlantic Ocean';
  if (lon >= -17 && lon < 34 && lat > 5) return 'in North Africa';
  if (lon >= 9 && lon < 40 && lat <= 5) return 'in southern Africa';
  if (lon >= -65 && lon < 20) return 'in the South Atlantic Ocean';
  if (lon >= 34 && lon < 60 && lat > 14) return 'on the Arabian Peninsula';
  if (lon >= 40 && lon < 52 && lat > 0) return 'near the Horn of Africa';
  if (lon >= 20 && lon < 113 && lat <= 8) return 'in the Indian Ocean';
  if (lon >= 68 && lon < 90 && lat > 8) return 'in South Asia';
  if (lon >= 34 && lon < 100) return 'in the northern Indian Ocean';
  if (lon >= 100 && lon < 122 && lat > -8) return 'in Southeast Asia';
  if (lon >= 113 && lon < 154 && lat < -11) return 'in Australia';
  if (lon >= -115 && lon < -84 && lat > 14) return 'in Mexico or the Gulf';
  if (lon >= -79 && lon < -50 && lat <= 10) return 'in South America';
  return 'in the Pacific Ocean';
}

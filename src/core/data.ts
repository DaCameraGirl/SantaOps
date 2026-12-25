/**
 * Synthetic, fictional operational data. No real people or children's personal information.
 * Recipients are identified only by codes and fictional first names with a city-level region.
 */
export interface Region {
  id: string;
  name: string;
  lat: number;
  lon: number;
  timezoneOffset: number;
  households: number;
}

export const NORTH_POLE = { id: "NP", name: "North Pole Workshop", lat: 89.9, lon: 0 };

export const REGIONS: Region[] = [
  { id: "NZ", name: "Auckland Sector", lat: -36.85, lon: 174.76, timezoneOffset: 13, households: 1800 },
  { id: "AU", name: "Sydney Sector", lat: -33.87, lon: 151.21, timezoneOffset: 11, households: 4200 },
  { id: "JP", name: "Tokyo Sector", lat: 35.68, lon: 139.69, timezoneOffset: 9, households: 6100 },
  { id: "IN", name: "Mumbai Sector", lat: 19.08, lon: 72.88, timezoneOffset: 5.5, households: 5200 },
  { id: "KE", name: "Nairobi Sector", lat: -1.29, lon: 36.82, timezoneOffset: 3, households: 2600 },
  { id: "DE", name: "Berlin Sector", lat: 52.52, lon: 13.4, timezoneOffset: 1, households: 3900 },
  { id: "UK", name: "London Sector", lat: 51.5, lon: -0.12, timezoneOffset: 0, households: 4400 },
  { id: "BR", name: "Sao Paulo Sector", lat: -23.55, lon: -46.63, timezoneOffset: -3, households: 4800 },
  { id: "US-E", name: "Jacksonville Sector", lat: 30.33, lon: -81.66, timezoneOffset: -5, households: 5600 },
  { id: "US-W", name: "Seattle Sector", lat: 47.61, lon: -122.33, timezoneOffset: -8, households: 3700 },
  { id: "CA", name: "Yellowknife Sector", lat: 62.45, lon: -114.37, timezoneOffset: -7, households: 900 },
  { id: "AK", name: "Anchorage Sector", lat: 61.22, lon: -149.9, timezoneOffset: -9, households: 1100 },
];

export interface Recipient {
  id: string;
  alias: string;
  regionId: string;
  wishlist: string[];
  constraints: string[];
}

export const RECIPIENTS: Recipient[] = [
  { id: "R-01", alias: "Aria", regionId: "NZ", wishlist: ["telescope-kit"], constraints: [] },
  { id: "R-02", alias: "Bodhi", regionId: "AU", wishlist: ["robot-arm-kit"], constraints: [] },
  { id: "R-03", alias: "Chiyo", regionId: "JP", wishlist: ["drone-mini"], constraints: ["no-batteries-lithium"] },
  { id: "R-04", alias: "Dev", regionId: "IN", wishlist: ["cricket-set"], constraints: [] },
  { id: "R-05", alias: "Imani", regionId: "KE", wishlist: ["art-studio-box"], constraints: [] },
  { id: "R-06", alias: "Felix", regionId: "DE", wishlist: ["train-set-deluxe"], constraints: [] },
  { id: "R-07", alias: "Greta", regionId: "UK", wishlist: ["chemistry-lab"], constraints: ["latex-allergy"] },
  { id: "R-08", alias: "Lucas", regionId: "BR", wishlist: ["football-pro"], constraints: [] },
  { id: "R-09", alias: "Maya", regionId: "US-E", wishlist: ["telescope-kit"], constraints: [] },
  { id: "R-10", alias: "Noah", regionId: "US-W", wishlist: ["drone-mini"], constraints: [] },
  { id: "R-11", alias: "Sila", regionId: "CA", wishlist: ["snow-science-kit"], constraints: [] },
  { id: "R-12", alias: "Tok", regionId: "AK", wishlist: ["sled-classic"], constraints: [] },
];

export interface Gift {
  sku: string;
  name: string;
  stock: number;
  dailyCapacity: number;
  attributes: string[];
  alternatives: string[];
}

export const INVENTORY: Gift[] = [
  { sku: "telescope-kit", name: "Star Explorer Telescope", stock: 1, dailyCapacity: 0, attributes: ["science", "optics"], alternatives: ["planetarium-projector", "snow-science-kit"] },
  { sku: "planetarium-projector", name: "Planetarium Projector", stock: 40, dailyCapacity: 30, attributes: ["science", "optics"], alternatives: [] },
  { sku: "robot-arm-kit", name: "Robot Arm Kit", stock: 25, dailyCapacity: 10, attributes: ["engineering"], alternatives: [] },
  { sku: "drone-mini", name: "Mini Drone", stock: 30, dailyCapacity: 10, attributes: ["electronics", "lithium-battery"], alternatives: ["kite-stunt"] },
  { sku: "kite-stunt", name: "Stunt Kite", stock: 60, dailyCapacity: 40, attributes: ["outdoor"], alternatives: [] },
  { sku: "cricket-set", name: "Cricket Set", stock: 20, dailyCapacity: 10, attributes: ["sport"], alternatives: [] },
  { sku: "art-studio-box", name: "Art Studio Box", stock: 35, dailyCapacity: 20, attributes: ["art"], alternatives: [] },
  { sku: "train-set-deluxe", name: "Deluxe Train Set", stock: 12, dailyCapacity: 5, attributes: ["model"], alternatives: [] },
  { sku: "chemistry-lab", name: "Junior Chemistry Lab", stock: 18, dailyCapacity: 8, attributes: ["science", "latex-gloves"], alternatives: ["crystal-garden"] },
  { sku: "crystal-garden", name: "Crystal Garden Kit", stock: 50, dailyCapacity: 30, attributes: ["science"], alternatives: [] },
  { sku: "football-pro", name: "Pro Football", stock: 70, dailyCapacity: 50, attributes: ["sport"], alternatives: [] },
  { sku: "snow-science-kit", name: "Snow Science Kit", stock: 22, dailyCapacity: 15, attributes: ["science"], alternatives: [] },
  { sku: "sled-classic", name: "Classic Sled", stock: 15, dailyCapacity: 6, attributes: ["outdoor"], alternatives: [] },
];

export interface Reindeer {
  name: string;
  readiness: number;
  restHoursRequired: number;
  maxLoadUnits: number;
}

export const REINDEER: Reindeer[] = [
  { name: "Dasher", readiness: 0.96, restHoursRequired: 2, maxLoadUnits: 120 },
  { name: "Dancer", readiness: 0.93, restHoursRequired: 2, maxLoadUnits: 110 },
  { name: "Prancer", readiness: 0.9, restHoursRequired: 3, maxLoadUnits: 110 },
  { name: "Vixen", readiness: 0.95, restHoursRequired: 2, maxLoadUnits: 115 },
  { name: "Comet", readiness: 0.72, restHoursRequired: 4, maxLoadUnits: 100 },
  { name: "Cupid", readiness: 0.91, restHoursRequired: 2, maxLoadUnits: 105 },
  { name: "Donner", readiness: 0.94, restHoursRequired: 2, maxLoadUnits: 125 },
  { name: "Blitzen", readiness: 0.97, restHoursRequired: 2, maxLoadUnits: 125 },
  { name: "Rudolph", readiness: 0.99, restHoursRequired: 1, maxLoadUnits: 100 },
];

export const regionById = (id: string): Region => {
  const r = REGIONS.find((x) => x.id === id);
  if (!r) throw new Error(`Unknown region ${id}`);
  return r;
};
export const giftBySku = (sku: string): Gift => {
  const g = INVENTORY.find((x) => x.sku === sku);
  if (!g) throw new Error(`Unknown gift ${sku}`);
  return g;
};

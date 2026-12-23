import { geocodeAsync, getForegroundPermissionsAsync, reverseGeocodeAsync, type LocationGeocodedAddress } from 'expo-location';

import { withTimeout } from './request';

export type Point = { lat: number; lng: number };
export type Place = Point & {
  name: string;
  /** Where it is, for example "Chikkaballapura, Karnataka". Can be empty. */
  area: string;
  /** The phone found this spot for the search, but nothing there is called that. The rider should check the pin. */
  unsure?: boolean;
};

// Three free sources that need no key. They are asked at the same time, because any of them can be down:
//   the phone: Android's own geocoder. Knows the most, gives one answer, needs location to be allowed.
//   Photon: OpenStreetMap search on a shared public server. Good for cafés, viewpoints and landmarks.
//   Open-Meteo: towns and villages only.
const PHOTON = 'https://photon.komoot.io';
const TOWNS = 'https://geocoding-api.open-meteo.com/v1/search';
const SOURCE_TIMEOUT_MS = 6_000;
/** Used for ranking until we know where the rider is. */
export const INDIA: Point = { lat: 21.5, lng: 78.9 };

export const DROPPED_PIN = 'Dropped pin';

/** Searches India only. Riders can still slide the map to a spot in Nepal or Bhutan. Calls onFound each time a source answers, best places first. Throws only if every source failed. */
export async function searchPlaces(text: string, near: Point | null, signal: AbortSignal, onFound: (places: Place[]) => void) {
  const found: Record<'phone' | 'photon' | 'towns', Place[]> = { phone: [], photon: [], towns: [] };
  const run = async (source: keyof typeof found, ask: Promise<Place[]>) => {
    found[source] = await ask;
    if (!signal.aborted) onFound(rank(text, near ?? INDIA, found));
  };
  const results = await Promise.allSettled([
    run('phone', askPhone(text)),
    run('photon', askPhoton(text, near, signal)),
    run('towns', askTowns(text, signal)),
  ]);
  const failures = results.filter((result) => result.status === 'rejected');
  if (failures.length === results.length) throw failures[0].reason;
}

/** What is at this point, or a "Dropped pin" if nobody knows. */
export async function placeAt(point: Point, signal: AbortSignal): Promise<Place> {
  const { lat, lng } = point;
  const place =
    (await phoneAddress(point).catch(() => null)) ??
    (await askJson<{ features: Feature[] }>(`${PHOTON}/reverse?lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}&lang=en`, signal)
      .then(({ features }) => features.flatMap(fromPhoton)[0])
      .catch(() => null));
  return place ? { ...place, lat, lng } : { lat, lng, name: DROPPED_PIN, area: `${lat.toFixed(4)}, ${lng.toFixed(4)}` };
}

function rank(text: string, near: Point, found: Record<'phone' | 'photon' | 'towns', Place[]>) {
  const typed = text.toLowerCase();
  const startsRight = ({ name }: Place) => name.toLowerCase().startsWith(typed);
  // "Hebbal" before "Hebbale", even if Hebbale is nearer.
  const match = (place: Place) => (place.name.toLowerCase() === typed ? 2 : startsRight(place) ? 1 : 0);
  const towns = [...found.towns].sort((a, b) => match(b) - match(a) || kmBetween(a, near) - kmBetween(b, near));
  const others = [...found.photon, ...towns];
  // The phone gives a position, but not what is there. Another source may know the name of the same spot.
  // "Lepak" may become "Lepakshi", but "Nandi Hills" must not become "Nandi Hills Playground".
  const sameName = (place: Place) => alike(place.name, text) || (startsRight(place) && !place.name.slice(typed.length).startsWith(' '));
  const best = found.phone.map((place) => others.find((other) => sameName(other) && kmBetween(other, place) < 5) ?? place);

  const places: Place[] = [];
  for (const place of [...best.filter(({ unsure }) => !unsure), ...others.filter(sameName), ...best, ...others]) {
    if (!places.some((kept) => kept.name.toLowerCase() === place.name.toLowerCase() && kmBetween(kept, place) < 5)) places.push(place);
  }
  return places.slice(0, 12);
}

// ---------- The phone ----------

/** True when allowing location would add the phone's own search. */
export const phoneSearchIsOff = async () => process.env.EXPO_OS !== 'web' && !(await getForegroundPermissionsAsync()).granted;

const phoneMayAnswer = async () => process.env.EXPO_OS !== 'web' && (await getForegroundPermissionsAsync()).granted;

async function askPhone(text: string): Promise<Place[]> {
  if (!(await phoneMayAnswer())) throw new Error('Location is not allowed, so the phone cannot search');
  const [hit] = await withTimeout(() => geocodeAsync(`${text}, India`), SOURCE_TIMEOUT_MS);
  if (!hit) return [];
  const point = { lat: hit.latitude, lng: hit.longitude };
  const [found] = await withTimeout(() => reverseGeocodeAsync(hit), SOURCE_TIMEOUT_MS).catch(() => []);
  if (found && found.isoCountryCode !== 'IN') return [];
  if (!found) return [{ ...point, name: DROPPED_PIN, area: `${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`, unsure: true }];
  // Never name it after what was typed: that would turn a typo, or a hotel the phone doesn't know, into a place.
  const town = found.city ?? found.subregion;
  const name = [found.name, found.district, found.city, found.subregion, found.street, found.region].find((part) => part && alike(part, text));
  if (name) return [{ ...point, name, area: areaOf(name, town, found.region) }];
  const address = fromPhone(point, found);
  return address ? [{ ...address, unsure: true }] : [];
}

async function phoneAddress({ lat, lng }: Point): Promise<Place | null> {
  if (!(await phoneMayAnswer())) return null;
  const [address] = await withTimeout(() => reverseGeocodeAsync({ latitude: lat, longitude: lng }), SOURCE_TIMEOUT_MS);
  return address ? fromPhone({ lat, lng }, address) : null;
}

function fromPhone({ lat, lng }: Point, address: LocationGeocodedAddress): Place | null {
  // The phone often calls a spot by its house number or a code like "8J4P+XQ".
  const named = address.name && !/^\d|\+/.test(address.name) ? address.name : null;
  const town = address.city ?? address.subregion;
  const name = named ?? address.street ?? address.district ?? town ?? address.region;
  return name ? { lat, lng, name, area: areaOf(name, town, address.region) } : null;
}

// ---------- Photon ----------

type Feature = {
  geometry: { coordinates: [number, number] };
  properties: Partial<Record<'name' | 'housenumber' | 'street' | 'district' | 'city' | 'county' | 'state' | 'country' | 'countrycode', string>>;
};

async function askPhoton(text: string, near: Point | null, signal: AbortSignal) {
  // Rounded to about 10 km: enough to rank results without sending exactly where the rider is.
  const bias = near ? `&lat=${near.lat.toFixed(1)}&lon=${near.lng.toFixed(1)}` : '';
  const url = `${PHOTON}/api/?q=${encodeURIComponent(text)}&limit=10&lang=en&countrycode=IN&osm_tag=${encodeURIComponent('!highway')}${bias}`;
  return (await askJson<{ features: Feature[] }>(url, signal)).features.filter(({ properties }) => properties.countrycode === 'IN').flatMap(fromPhoton);
}

function fromPhoton({ geometry, properties: p }: Feature): Place[] {
  const [lng, lat] = geometry.coordinates;
  const address = p.street && [p.housenumber, p.street].filter(Boolean).join(' ');
  const name = p.name ?? address ?? p.district ?? p.city ?? p.county ?? p.state;
  return name ? [{ name, area: areaOf(name, p.city ?? p.county, p.state ?? p.country), lat, lng }] : [];
}

// ---------- Open-Meteo ----------

type Town = { name: string; latitude: number; longitude: number; admin1?: string; admin2?: string; country?: string };

async function askTowns(text: string, signal: AbortSignal) {
  const { results = [] } = await askJson<{ results?: Town[] }>(`${TOWNS}?name=${encodeURIComponent(text)}&count=10&language=en&countryCode=IN`, signal);
  return results.map(
    ({ name, latitude, longitude, admin1, admin2, country }): Place => ({
      name: plain(name),
      area: areaOf(name, admin2, admin1 ?? country),
      lat: latitude,
      lng: longitude,
    }),
  );
}

// ---------- Shared ----------

/** "Lepākshi" -> "Lepakshi", the way riders type it and other sources spell it. */
const plain = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Same name apart from a typo or an old spelling: "Mysore Palac" and "Mysuru Palace", "Bangalore" and "Bengaluru". */
function alike(a: string, b: string) {
  const [from, to] = [a, b].map((name) => plain(name).toLowerCase().trim());
  // Counts the letters to add, remove or change to get from one to the other.
  let row = Array.from({ length: to.length + 1 }, (_, i) => i);
  for (let i = 1; i <= from.length; i++) {
    const next = [i];
    for (let j = 1; j <= to.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (from[i - 1] === to[j - 1] ? 0 : 1));
    row = next;
  }
  return row[to.length] <= Math.max(from.length, to.length) / 3;
}

const areaOf = (name: string, ...parts: (string | null | undefined)[]) => [...new Set(parts.filter((part) => part && part !== name))].join(', ');

async function askJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await withTimeout(() => fetch(url, { signal }), SOURCE_TIMEOUT_MS);
  if (!response.ok) throw new Error(`Place search answered ${response.status}`);
  return (await response.json()) as T;
}

/** Straight-line distance. The road is always longer. */
export function kmBetween(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

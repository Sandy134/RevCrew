import { useEffect, useState } from 'react';

import { kmBetween, type Point } from './places';
import { withTimeout } from './request';

// Two free servers that need no key. They are shared and public, so each route is asked for once and then
// saved with the ride.
//   Valhalla: real motorcycle routes, but not for the longest trips.
//   OSRM: car routes of any length. Close to a bike's distance.
const VALHALLA = 'https://valhalla1.openstreetmap.de/route';
const OSRM = 'https://router.project-osrm.org/route/v1/driving';
const TIMEOUT_MS = 10_000;
const MAX_POINTS = 600;

/** `minutes` is time on the bike, without breaks. */
export type Road = { km: number; minutes: number; line: Point[] };

const known = new Map<string, Promise<Road>>();

export const pathKey = (path: Point[]) => path.map(({ lat, lng }) => `${lat.toFixed(5)},${lng.toFixed(5)}`).join(';');
export const fromPathKey = (key: string): Point[] =>
  key.split(';').map((pair) => {
    const [lat, lng] = pair.split(',').map(Number);
    return { lat, lng };
  });

/** The way through these places on a motorcycle, in this order. Throws if no server has an answer. */
export function roadThrough(path: Point[]): Promise<Road> {
  const key = pathKey(path);
  const before = known.get(key);
  if (before) return before;
  const road = askValhalla(path).catch(() => askOsrm(path));
  known.set(key, road);
  road.catch(() => known.delete(key)); // so trying again really asks again
  return road;
}

/** Keeps a saved ride's road, so editing the ride doesn't ask for it again. */
export function rememberRoad(path: Point[], saved: { distance_km: number | null; riding_min?: number | null; route: string | null }) {
  if (saved.distance_km === null || saved.riding_min == null || !saved.route) return;
  known.set(pathKey(path), Promise.resolve({ km: saved.distance_km, minutes: saved.riding_min, line: decodeLine(saved.route) }));
}

export function useRoad(path: Point[]) {
  const key = pathKey(path);
  const [answer, setAnswer] = useState<{ key: string; road: Road | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stale = false;
    roadThrough(fromPathKey(key)).then(
      (road) => !stale && setAnswer({ key, road }),
      (error) => {
        if (stale) return;
        console.warn('Could not get the road:', error);
        setAnswer({ key, road: null });
      },
    );
    return () => {
      stale = true;
    };
  }, [key, attempt]);

  const current = answer?.key === key ? answer : null;
  return {
    road: current?.road ?? null,
    failed: current !== null && current.road === null,
    retry: () => {
      setAnswer(null);
      setAttempt((n) => n + 1);
    },
  };
}

export const straightKm = (path: Point[]) => path.slice(1).reduce((km, point, i) => km + kmBetween(path[i], point), 0);

async function askValhalla(path: Point[]): Promise<Road> {
  const request = {
    locations: path.map(({ lat, lng }) => ({ lat, lon: lng })),
    costing: 'motorcycle',
    directions_type: 'none',
    units: 'kilometers',
    generalize: Math.max(10, Math.round(straightKm(path))), // metres of detail to drop: more on long trips
  };
  type Answer = { trip: { summary: { length: number; time: number }; legs: { shape: string }[] } };
  const { trip } = await askJson<Answer>(`${VALHALLA}?json=${encodeURIComponent(JSON.stringify(request))}`);
  return {
    km: trip.summary.length,
    minutes: trip.summary.time / 60,
    line: thin(trip.legs.flatMap(({ shape }) => decodeLine(shape, 6))),
  };
}

/** OSRM times are for a car on empty roads. Valhalla says about twice that for the same trips in India. */
const OSRM_TIME_FACTOR = 2;

async function askOsrm(path: Point[]): Promise<Road> {
  const places = path.map(({ lat, lng }) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(';');
  type Answer = { routes: { distance: number; duration: number; geometry: string }[] };
  const { routes } = await askJson<Answer>(`${OSRM}/${places}?overview=simplified&geometries=polyline`);
  return { km: routes[0].distance / 1000, minutes: (routes[0].duration / 60) * OSRM_TIME_FACTOR, line: thin(decodeLine(routes[0].geometry)) };
}

async function askJson<T>(url: string): Promise<T> {
  const response = await withTimeout((signal) => fetch(url, { signal }), TIMEOUT_MS);
  if (!response.ok) throw new Error(`Routing answered ${response.status}`);
  return (await response.json()) as T;
}

function thin(line: Point[]) {
  const step = Math.ceil(line.length / MAX_POINTS);
  return line.filter((_, i) => i % step === 0 || i === line.length - 1);
}

// Google's "encoded polyline" format, which both servers use.

export function encodeLine(line: Point[]) {
  let text = '';
  const last = [0, 0];
  for (const { lat, lng } of line) {
    [lat, lng].forEach((degrees, i) => {
      const value = Math.round(degrees * 1e5);
      const change = value - last[i];
      last[i] = value;
      let bits = change < 0 ? ~(change << 1) : change << 1;
      while (bits >= 0x20) {
        text += String.fromCharCode((0x20 | (bits & 0x1f)) + 63);
        bits >>= 5;
      }
      text += String.fromCharCode(bits + 63);
    });
  }
  return text;
}

export function decodeLine(text: string, decimals = 5): Point[] {
  const line: Point[] = [];
  const last = [0, 0];
  let at = 0;
  while (at < text.length) {
    for (let i = 0; i < 2; i++) {
      let bits = 0;
      let shift = 0;
      let chunk: number;
      do {
        chunk = text.charCodeAt(at++) - 63;
        bits |= (chunk & 0x1f) << shift;
        shift += 5;
      } while (chunk >= 0x20);
      last[i] += bits & 1 ? ~(bits >> 1) : bits >> 1;
    }
    line.push({ lat: last[0] / 10 ** decimals, lng: last[1] / 10 ** decimals });
  }
  return line;
}

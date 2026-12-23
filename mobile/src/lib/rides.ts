import { isNewPhoto, photoUrl, uploadPhoto } from './photo';
import { DROPPED_PIN, kmBetween, type Place, type Point } from './places';
import { withTimeout } from './request';
import type { Profile } from './rider';
import { encodeLine, type Road } from './roads';
import { supabase } from './supabase';

export type RideType = 'touring' | 'off_road' | 'city' | 'sport_track';

/** `back` means after the destination, on the way home. */
export type SavedStop = { name: string; lat: number; lng: number; back: boolean };

/** The parts of a ride that its card shows. */
export type RideInfo = {
  title: string;
  ride_type: RideType;
  start_name: string;
  start_lat: number;
  start_lng: number;
  destination_name: string;
  destination_lat: number;
  destination_lng: number;
  /** ISO time. */
  starts_at: string;
  /** Planned end, ISO time. Null on rides posted before this existed. */
  ends_at: string | null;
  /** The whole route by road. Null if no route was found. */
  distance_km: number | null;
  /** Minutes on the bike, without breaks. Missing until migration 003 has run. */
  riding_min?: number | null;
  stops?: SavedStop[];
  /** Ends back at the start. */
  round_trip?: boolean;
  /** The road as an encoded line. */
  route: string | null;
  /** Its file in the ride-photos bucket, or a photo that isn't uploaded yet. Null for the app's own look. */
  photo_path: string | null;
  /** Including the host. */
  max_riders: number;
};
export type Ride = RideInfo & {
  id: string;
  host_id: string;
  status: 'open' | 'active' | 'completed' | 'cancelled';
  /** When it really ended or was cancelled. */
  ended_at: string | null;
  host: { nickname: string | null } | null;
  crew: { user_id: string }[];
};

/** What the rest of the crew sees of a rider. */
export type CrewRider = Pick<Profile, 'nickname' | 'avatar_url' | 'is_founder' | 'bike_model' | 'rider_type' | 'experience_km'>;
export type CrewMember = {
  user_id: string;
  role: 'host' | 'member';
  joined_at: string;
  /** Null if they have blocked this rider. */
  rider: CrewRider | null;
};
/** A ride with everything its Ride Room shows. */
export type Room = Omit<Ride, 'crew'> & { crew: CrewMember[] };

export const RIDE_TYPES: { value: RideType; label: string; about: string; icon: number }[] = [
  { value: 'touring', label: 'Touring', about: 'Highways, views and long stops', icon: require('../../assets/images/icons/tourer.svg') },
  { value: 'off_road', label: 'Off-road', about: 'Trails, gravel and water crossings', icon: require('../../assets/images/icons/off-roader.svg') },
  { value: 'city', label: 'City', about: 'Breakfast runs and night cruises', icon: require('../../assets/images/icons/city.svg') },
  { value: 'sport_track', label: 'Sport / Track', about: 'Twisties and track days', icon: require('../../assets/images/icons/track.svg') },
];

export type Stop = Place & { back: boolean };
/** Which place the map picker is choosing. `index` is null for a new stop. */
export type PlaceTarget = 'start' | 'destination' | { index: number | null; back: boolean };

/** What the form holds while the host is planning. */
export type RideDraft = {
  start: Place | null;
  destination: Place | null;
  /** In riding order. The ones with `back` only count on a round trip. */
  stops: Stop[];
  roundTrip: boolean;
  /** Midnight at the start of the chosen day, on the phone's clock. */
  day: Date | null;
  /** Minutes after midnight. */
  minutes: number;
  endDay: Date | null;
  endMinutes: number;
  rideType: RideType | null;
  title: string;
  maxRiders: number;
  /** Like `photo_path` of a ride. */
  photo: string | null;
};

// These match the checks on public.rides in supabase/schema.sql.
export const RIDE_LIMITS = { minTitle: 3, maxTitle: 100, placeName: 200, minRiders: 2, maxRiders: 100, stops: 8 };

export const EMPTY_RIDE: RideDraft = {
  start: null,
  destination: null,
  stops: [],
  roundTrip: false,
  day: null,
  minutes: 6 * 60,
  endDay: null,
  endMinutes: 18 * 60,
  rideType: null,
  title: '',
  maxRiders: 10,
  photo: null,
};

export type RideProblems = Partial<Record<keyof RideDraft, string>>;

export function findRideProblems(draft: RideDraft, now = new Date()): RideProblems {
  const problems: RideProblems = {};
  if (!draft.start) problems.start = 'Pick where everyone meets';
  if (!draft.destination) problems.destination = 'Pick where you’re headed';
  else if (samePlace(draft.start, draft.destination)) {
    problems.destination = 'This is the start. For a loop, pick the place you’re riding to and turn on “Ride back to start”';
  }
  if (!draft.day) problems.day = 'Pick a day';
  else if (timeOn(draft.day, draft.minutes) <= now) problems.minutes = 'That time has already passed';
  if (draft.day && draft.endDay && timeOn(draft.endDay, draft.endMinutes) <= timeOn(draft.day, draft.minutes)) {
    problems.endMinutes = 'The ride has to end after it starts';
  }
  if (!draft.rideType) problems.rideType = 'Pick the kind of ride';
  if (draft.title.trim().length < RIDE_LIMITS.minTitle) problems.title = 'Give your ride a name';
  return problems;
}

/** Only call this with a draft that has no problems. */
export function toRide(draft: RideDraft, road: Road | null): RideInfo {
  const { start, destination, day, endDay, rideType } = draft;
  if (!start || !destination || !day || !endDay || !rideType) throw new Error('The ride is not finished');
  return {
    title: draft.title.trim(),
    ride_type: rideType,
    start_name: savedName(start),
    start_lat: start.lat,
    start_lng: start.lng,
    destination_name: savedName(destination),
    destination_lat: destination.lat,
    destination_lng: destination.lng,
    starts_at: timeOn(day, draft.minutes).toISOString(),
    ends_at: timeOn(endDay, draft.endMinutes).toISOString(),
    stops: stopsOf(draft).map((stop) => ({ name: savedName(stop), lat: stop.lat, lng: stop.lng, back: stop.back })),
    round_trip: draft.roundTrip,
    riding_min: road && Math.round(road.minutes),
    distance_km: road && Math.round(road.km * 10) / 10,
    route: road && encodeLine(road.line),
    max_riders: draft.maxRiders,
    photo_path: draft.photo,
  };
}

/** What to show as the photo of a ride, or null if it has none. */
export const ridePhoto = ({ photo_path }: Pick<RideInfo, 'photo_path'>) =>
  photo_path && (isNewPhoto(photo_path) ? photo_path : photoUrl('ride-photos', photo_path));

const samePlace = (a: Point | null, b: Point | null) => a !== null && b !== null && kmBetween(a, b) < 0.1;

const stopsOf = ({ stops, roundTrip }: RideDraft) => stops.filter(({ back }) => roundTrip || !back);

/** Every place in riding order. A round trip ends with its start again. Null until both ends are picked. */
export function pathOf(draft: RideDraft): Place[] | null {
  const { start, destination, roundTrip } = draft;
  if (!start || !destination) return null;
  const stops = stopsOf(draft);
  return [start, ...stops.filter(({ back }) => !back), destination, ...stops.filter(({ back }) => back), ...(roundTrip ? [start] : [])];
}

/** A suggested name. Empty when the place has none. */
export const titleFor = ({ name }: Place) => (name === DROPPED_PIN ? '' : `Ride to ${name}`.slice(0, RIDE_LIMITS.maxTitle));

export const savedName = ({ name, area }: Place) => (area ? `${name}, ${area}` : name).slice(0, RIDE_LIMITS.placeName);

const timeOn = (day: Date, minutes: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
export const addDays = (day: Date, days: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);

/** Calendar days a ride touches: 1 for a day trip, 2 if it ends the day after. */
export const tripDays = (start: Date, end: Date) =>
  1 + Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000);

/** For example "2 days, 1 night". */
export function tripLength(start: Date, end: Date) {
  const days = tripDays(start, end);
  return days > 1 ? `${days} days, ${days - 1} ${days === 2 ? 'night' : 'nights'}` : 'day trip';
}

/** The draft after picking a start day. The trip keeps its length. */
export function withDay(draft: RideDraft, day: Date): Partial<RideDraft> {
  const nights = draft.day && draft.endDay ? tripDays(draft.day, draft.endDay) - 1 : 0;
  return { day, endDay: addDays(day, nights) };
}

/** The last upload, so trying again after a failed save doesn't upload the same photo twice. */
let lastUpload: { photo: string; path: string } | null = null;

/** The ride as the database keeps it: a new photo is uploaded first. */
async function withUploadedPhoto(ride: RideInfo, hostId: string): Promise<RideInfo> {
  const photo = ride.photo_path;
  if (!photo || !isNewPhoto(photo)) return ride;
  if (lastUpload?.photo !== photo) lastUpload = { photo, path: await uploadPhoto('ride-photos', hostId, photo) };
  return { ...ride, photo_path: lastUpload.path };
}

/** Saves the ride. Pass `again` after a failed try, which may have reached the server without us hearing back. */
export async function postRide(ride: RideInfo, hostId: string, again: boolean) {
  if (again) {
    const { data, error } = await withTimeout((signal) =>
      supabase
        .from('rides')
        .select('id')
        .match({ host_id: hostId, title: ride.title, starts_at: ride.starts_at, status: 'open' })
        .limit(1)
        .abortSignal(signal),
    );
    if (error) throw error;
    if (data.length > 0) return;
  }
  const saved = await withUploadedPhoto(ride, hostId);
  const { error } = await withTimeout((signal) => supabase.from('rides').insert(saved).abortSignal(signal));
  if (error) throw error;
  lastUpload = null; // the next ride gets its own file, even with the same photo
}

/** Riders in a ride, and who hosts it, come along with every ride we load. */
const RIDE = '*, host:profiles!rides_host_id_fkey(nickname), crew:ride_members(user_id)';
/** For rides without an end time. */
const STILL_SHOWN_MS = 12 * 60 * 60 * 1000;

/** Rides this rider hosts or has joined, soonest first. Stays until it ends. */
export async function fetchMyRides(userId: string): Promise<Ride[]> {
  const { data, error } = await withTimeout((signal) =>
    supabase
      .from('rides')
      .select(`${RIDE}, mine:ride_members!inner(user_id)`)
      .eq('mine.user_id', userId)
      .in('status', ['open', 'active', 'cancelled'])
      .or(`ends_at.gte.${new Date().toISOString()},and(ends_at.is.null,starts_at.gte.${new Date(Date.now() - STILL_SHOWN_MS).toISOString()})`)
      .order('starts_at')
      .limit(50)
      .abortSignal(signal)
      .overrideTypes<Ride[], { merge: false }>(),
  );
  if (error) throw error;
  // The host knows they cancelled. Everyone else has to be told.
  return data.filter((ride) => ride.status !== 'cancelled' || ride.host_id !== userId);
}

/** Upcoming rides by other riders that still have room, soonest first. */
export async function fetchOpenRides(userId: string): Promise<Ride[]> {
  const { data, error } = await withTimeout((signal) =>
    supabase
      .from('rides')
      .select(RIDE)
      .eq('status', 'open')
      .neq('host_id', userId)
      .gt('starts_at', new Date().toISOString())
      .order('starts_at')
      .limit(50)
      .abortSignal(signal)
      .overrideTypes<Ride[], { merge: false }>(),
  );
  if (error) throw error;
  return data.filter((ride) => !isInCrew(ride, userId) && ride.crew.length < ride.max_riders);
}

/** One ride, or null if it is gone or this rider may not see it. */
export async function fetchRide(id: string): Promise<Ride | null> {
  const { data, error } = await withTimeout((signal) =>
    supabase.from('rides').select(RIDE).eq('id', id).abortSignal(signal).maybeSingle<Ride>(),
  );
  if (error) throw error;
  return data;
}

/** Like fetchRide, with the profiles of the crew. The host comes first, then whoever joined first. */
export async function fetchRoom(id: string): Promise<Room | null> {
  const { data, error } = await withTimeout((signal) =>
    supabase
      .from('rides')
      .select(
        `*, host:profiles!rides_host_id_fkey(nickname), crew:ride_members(user_id, role, joined_at,
         rider:profiles!ride_members_user_id_fkey(nickname, avatar_url, is_founder, bike_model, rider_type, experience_km))`,
      )
      .eq('id', id)
      .abortSignal(signal)
      .maybeSingle<Room>(),
  );
  if (error) throw error;
  data?.crew.sort((a, b) => Number(b.role === 'host') - Number(a.role === 'host') || (a.joined_at < b.joined_at ? -1 : 1));
  return data;
}

type Times = Pick<Ride, 'starts_at' | 'ends_at'>;
/** The planned end, in milliseconds. */
export const plannedEnd = ({ starts_at, ends_at }: Times) => (ends_at ? new Date(ends_at).getTime() : new Date(starts_at).getTime() + STILL_SHOWN_MS);
export const isOver = (ride: Times, now: Date) => plannedEnd(ride) <= now.getTime();

export const isInCrew = (ride: Ride, userId: string) => ride.crew.some(({ user_id }) => user_id === userId);

/** Something the rider can be told as it is, for example "This ride is full". */
export class RideError extends Error {}

export async function joinRide(id: string) {
  const { error } = await withTimeout((signal) => supabase.rpc('join_ride', { p_ride_id: id }).abortSignal(signal));
  if (error) throw explained(error);
}

export async function leaveRide(id: string, userId: string) {
  const { error } = await withTimeout((signal) => supabase.from('ride_members').delete().match({ ride_id: id, user_id: userId }).abortSignal(signal));
  if (error) throw error;
}

/** Only the host can do this. The rider can join again, unless the host blocks them. */
export const removeRider = leaveRide;

export async function updateRide({ id, host_id, photo_path: before }: Ride, ride: RideInfo) {
  const saved = await withUploadedPhoto(ride, host_id);
  await changeOpenRide(id, saved);
  lastUpload = null;
  if (!before || before === saved.photo_path) return;
  supabase.storage
    .from('ride-photos')
    .remove([before])
    .then(({ error }) => error && console.warn('Could not delete the old ride photo:', error));
}
export const cancelRide = (id: string) => changeOpenRide(id, { status: 'cancelled' });

async function changeOpenRide(id: string, change: RideInfo | { status: 'cancelled' }) {
  const { data, error } = await withTimeout((signal) =>
    supabase.from('rides').update(change).match({ id, status: 'open' }).select('id').abortSignal(signal),
  );
  if (error) throw explained(error);
  if (data.length === 0) throw new RideError('This ride can’t be changed any more.');
}

/** P0001 and P0002 are the messages written for riders in supabase/schema.sql. */
export const explained = (error: { code: string; message: string }) => (/^P000[12]$/.test(error.code) ? new RideError(`${error.message}.`) : error);

export const explain = (error: unknown, otherwise: string) => (error instanceof RideError ? error.message : otherwise);

/** The form, filled in with a ride that already exists. */
export function toRideDraft(ride: RideInfo): RideDraft {
  const startsAt = new Date(ride.starts_at);
  // Older rides have no end: suggest the same evening, or an hour later for a night ride.
  const sameEvening = timeOn(startsAt, EMPTY_RIDE.endMinutes);
  const endsAt = ride.ends_at ? new Date(ride.ends_at) : sameEvening > startsAt ? sameEvening : new Date(startsAt.getTime() + 3_600_000);
  return {
    start: savedPlace(ride.start_name, ride.start_lat, ride.start_lng),
    destination: savedPlace(ride.destination_name, ride.destination_lat, ride.destination_lng),
    stops: savedStops(ride).map(({ name, lat, lng, back }) => ({ ...savedPlace(name, lat, lng), back })),
    roundTrip: ride.round_trip ?? false,
    day: addDays(startsAt, 0),
    minutes: startsAt.getHours() * 60 + startsAt.getMinutes(),
    endDay: addDays(endsAt, 0),
    endMinutes: endsAt.getHours() * 60 + endsAt.getMinutes(),
    rideType: ride.ride_type,
    title: ride.title,
    maxRiders: ride.max_riders,
    photo: ride.photo_path,
  };
}

/** The database only checks that stops are a list, so leave out anything that isn't a real stop. */
export const savedStops = ({ stops }: RideInfo) =>
  (Array.isArray(stops) ? stops : []).filter((stop) => typeof stop?.name === 'string' && Number.isFinite(stop.lat) && Number.isFinite(stop.lng));

/** Undoes savedName. */
export function savedPlace(saved: string, lat: number, lng: number): Place {
  const [name, ...area] = saved.split(', ');
  return { name, area: area.join(', '), lat, lng };
}

/** The place a target has now, or null. */
export const placeAtTarget = (draft: RideDraft, target: PlaceTarget) =>
  typeof target === 'string' ? draft[target] : target.index === null ? null : draft.stops[target.index];

/** The draft after picking a place on the map. */
export function withPlace(draft: RideDraft, target: PlaceTarget, place: Place): RideDraft {
  // Suggest a name, unless the host already wrote their own.
  const untouched = draft.title === '' || (draft.destination !== null && draft.title === titleFor(draft.destination));
  let next: RideDraft;
  if (typeof target === 'string') {
    next = { ...draft, [target]: place };
  } else {
    const stop = { ...place, back: target.back };
    next = { ...draft, stops: target.index === null ? [...draft.stops, stop] : draft.stops.map((old, i) => (i === target.index ? stop : old)) };
  }

  // "A, B, C and then A again" is a loop: the last stop before coming home becomes the destination.
  const last = next.stops.findLastIndex(({ back }) => !back);
  if (samePlace(next.start, next.destination) && last >= 0) {
    const { back: _back, ...destination } = next.stops[last];
    next = { ...next, destination, roundTrip: true, stops: next.stops.filter((_, i) => i !== last) };
  }
  return { ...next, title: untouched && next.destination ? titleFor(next.destination) : next.title };
}

export const formatTime = (date: Date) => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const formatDay = (date: Date) => date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
export const formatDistance = (km: number) => (km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km).toLocaleString()} km`);

/** For example "3 h 20 min". Rounded, because it is only an estimate. */
export function formatRidingTime(minutes: number) {
  const rounded = minutes < 600 ? Math.max(5, Math.round(minutes / 5) * 5) : Math.round(minutes / 60) * 60;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return [hours > 0 && `${hours} h`, rest > 0 && `${rest} min`].filter(Boolean).join(' ');
}

/** A rider's profile row. Other signed-in riders can read it, so nothing private belongs here. */
export type Profile = {
  id: string;
  full_name: string | null;
  nickname: string | null;
  bike_model: string | null;
  experience_km: number | null;
  age: number | null;
  gender: Gender | null;
  rider_type: RiderType | null;
  avatar_url: string | null;
  /** Set by hand in the database; riders can't change it. Missing until the founder migration has run. */
  is_founder?: boolean;
  /** Worked out by the database once every field above except the photo is filled in. */
  is_complete: boolean;
};

export type ProfileUpdate = Omit<Profile, 'id' | 'avatar_url' | 'is_founder' | 'is_complete'>;

export type RiderType = 'tourer' | 'off_roader' | 'city_commuter' | 'sport_track';
export type Gender = 'male' | 'female' | 'non_binary' | 'prefer_not_to_say';

export const RIDER_TYPES: { value: RiderType; label: string; about: string; icon: number }[] = [
  { value: 'tourer', label: 'Tourer', about: 'Long highways, longer weekends', icon: require('../../assets/images/icons/tourer.svg') },
  { value: 'off_roader', label: 'Off-roader', about: 'Trails, mud and mountain passes', icon: require('../../assets/images/icons/off-roader.svg') },
  { value: 'city_commuter', label: 'City / Commuter', about: 'Daily rides and breakfast runs', icon: require('../../assets/images/icons/city.svg') },
  { value: 'sport_track', label: 'Sport / Track', about: 'Corners, apexes and lap times', icon: require('../../assets/images/icons/track.svg') },
];

export const GENDERS: { value: Gender; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'non_binary', label: 'Non-binary' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

/** What the form holds while the rider is typing. */
export type Draft = {
  /** A web address, or a data URI for a photo that was just picked. */
  photo: string | null;
  fullName: string;
  nickname: string;
  bikeModel: string;
  experienceKm: string;
  age: string;
  gender: Gender | null;
  riderType: RiderType | null;
};

// These match the checks on public.profiles in supabase/schema.sql.
export const LIMITS = { fullName: 80, nickname: 30, bikeModel: 80, maxKm: 5_000_000, minAge: 18, maxAge: 100 };

export const toDraft = (profile: Profile): Draft => ({
  photo: profile.avatar_url,
  fullName: profile.full_name ?? '',
  nickname: profile.nickname ?? '',
  bikeModel: profile.bike_model ?? '',
  experienceKm: profile.experience_km?.toString() ?? '',
  age: profile.age?.toString() ?? '',
  gender: profile.gender,
  riderType: profile.rider_type,
});

export type Problems = Partial<Record<keyof Draft, string>>;

export function findProblems(draft: Draft): Problems {
  const problems: Problems = {};
  if (!draft.fullName.trim()) problems.fullName = 'Enter your name';
  if (!draft.nickname.trim()) problems.nickname = 'Pick a nickname';
  if (!draft.bikeModel.trim()) problems.bikeModel = 'Pick what you ride';
  if (!draft.riderType) problems.riderType = 'Pick your riding style';
  if (!draft.experienceKm) problems.experienceKm = 'Enter a rough number. 0 is fine too';
  else if (Number(draft.experienceKm) > LIMITS.maxKm) problems.experienceKm = `The most you can enter is ${formatKm(LIMITS.maxKm)} km`;
  if (!draft.age) problems.age = 'Enter your age';
  else if (Number(draft.age) < LIMITS.minAge) problems.age = `RevCrew is for riders ${LIMITS.minAge} and older`;
  else if (Number(draft.age) > LIMITS.maxAge) problems.age = 'Check your age';
  if (!draft.gender) problems.gender = 'Pick one';
  return problems;
}

/** Everything except the photo, which has to be uploaded first. Only call this with a draft that has no problems. */
export const toUpdate = (draft: Draft): ProfileUpdate => ({
  full_name: draft.fullName.trim(),
  nickname: draft.nickname.trim(),
  bike_model: draft.bikeModel.trim(),
  experience_km: Number(draft.experienceKm),
  age: Number(draft.age),
  gender: draft.gender,
  rider_type: draft.riderType,
});

export const onlyDigits = (text: string) => text.replace(/[^0-9]/g, '');
export const formatKm = (km: number) => km.toLocaleString();

/** Google hands out a 96px photo by default; ask for one that stays sharp on the rider card. */
export const sharpPhoto = (url: string) => url.replace(/=s\d+-c$/, '=s400-c');

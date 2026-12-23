import type { Profile } from './rider';

type Facts = Pick<Profile, 'rider_type' | 'experience_km'>;
export type Match = { label: string; reason: string; level: 0 | 1 | 2 };

/** Riders within about 2.5 times each other's distance count as similar. The extra 1000 km keeps beginners together. */
const SIMILAR = 2.5;
const LABELS = ['Mixed match', 'Good match', 'Great match'];

/** How well two riders fit together, from riding style and experience. Null if either profile isn't filled in. */
export function matchOf(me: Facts, other: Facts): Match | null {
  if (!me.rider_type || !other.rider_type || me.experience_km === null || other.experience_km === null) return null;
  const sameStyle = me.rider_type === other.rider_type;
  const ratio = (other.experience_km + 1000) / (me.experience_km + 1000);
  const similar = ratio <= SIMILAR && ratio >= 1 / SIMILAR;
  const level = (Number(sameStyle) + Number(similar)) as Match['level'];
  const experience = similar ? 'similar experience' : ratio > 1 ? 'has ridden more than you' : 'has ridden less than you';
  return { level, label: LABELS[level], reason: `${sameStyle ? 'Same style' : 'Different style'}, ${experience}` };
}

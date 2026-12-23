import type { Place } from '@/lib/places';
import { placeAtTarget, type PlaceTarget, type RideDraft } from '@/lib/rides';

import { PlacePicker } from './place-picker';

type Props = { draft: RideDraft; target: PlaceTarget; onPick: (place: Place) => void; onClose: () => void };

/** The map picker for one of a ride's places. A place that isn't picked yet opens near the others. */
export function RidePlacePicker({ draft, target, onPick, onClose }: Props) {
  const inRide = [draft.start, ...draft.stops, draft.destination].filter((place) => place !== null);
  return (
    <PlacePicker
      title={target === 'start' ? 'Start here' : target === 'destination' ? 'Ride here' : 'Stop here'}
      value={placeAtTarget(draft, target)}
      near={draft.stops.at(-1) ?? draft.start ?? draft.destination}
      inRide={inRide}
      onPick={onPick}
      onClose={onClose}
    />
  );
}

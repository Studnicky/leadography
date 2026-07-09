import { MapOverlayControl } from '../map/MapOverlayControl.js';
import { shallowEqual } from '../react/shallowEqual.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
/**
 * TripsToggle — toggle click→lead motion overlay on the map.
 * @module
 */
import { Button } from '../ui/button.js';

export function TripsToggle({ 'disabled': locked = false }: { readonly 'disabled'?: boolean }): React.JSX.Element {
  const { trips, tripsPending, tripsVisible } = useAppSelector(
    (s) => {return { 'trips': s.trips, 'tripsPending': s.tripsPending, 'tripsVisible': s.tripsVisible };},
    shallowEqual
  );
  const dispatch = useDispatch();

  const handleToggle = (): void => {
    if (locked) { return; }
    if (!tripsVisible) {
      dispatch({ 'queryId': `trips-${Date.now()}`, 'type': 'REQUEST_TRIPS' });
    } else {
      dispatch({ 'type': 'SET_TRIPS_VISIBLE', 'visible': false });
    }
  };

  let label: string;
  if (tripsPending) {
    label = 'loading trips…';
  } else if (tripsVisible && trips.length === 0) {
    label = 'no click→lead pairs';
  } else if (tripsVisible) {
    label = `hide motion (${trips.length} trips)`;
  } else {
    label = 'show click→lead motion';
  }

  return (
    <MapOverlayControl
      embedded
      className={`w-full min-w-0 ${tripsVisible ? 'border-[var(--primary)]' : ''}`}
    >
      <Button
        disabled={locked}
        className={`h-full w-full rounded-full px-0 text-[11px] font-mono whitespace-nowrap ${tripsVisible ? 'text-[var(--primary)]' : 'text-[var(--foreground)]'}`}
        onClick={handleToggle}
        type='button'
        variant='ghost'
      >
        {label}
      </Button>
    </MapOverlayControl>
  );
}

/**
 * TripsToggle — toggle click→lead motion overlay on the map.
 * @module
 */
import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

export function TripsToggle(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();

  const handleToggle = (): void => {
    if (!state.tripsVisible) {
      dispatch({ 'queryId': `trips-${Date.now()}`, 'type': 'REQUEST_TRIPS' });
    } else {
      dispatch({ 'type': 'SET_TRIPS_VISIBLE', 'visible': false });
    }
  };

  let label: string;
  if (state.tripsPending) {
    label = 'loading trips…';
  } else if (state.tripsVisible) {
    label = `hide motion (${state.trips.length} trips)`;
  } else {
    label = 'show click→lead motion';
  }

  return (
    <button onClick={handleToggle} type='button'>
      {label}
    </button>
  );
}

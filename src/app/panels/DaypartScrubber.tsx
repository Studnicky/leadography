/**
 * DaypartScrubber — local-hour filter control (0–23) for the map.
 *
 * Client-side filter over already-streamed pockets. Dispatches SET_DAYPART
 * to set or clear the selectedDaypart in AppState. No worker round-trip.
 *
 * @module
 */

import { useAppState } from '../react/useAppState.js';
import { useDispatch } from '../react/useDispatch.js';

class DaypartLabel {
  static format(hour: number): string {
    const result = `${String(hour).padStart(2, '0')}:00 local`;
    return result;
  }
}

export function DaypartScrubber(): React.JSX.Element {
  const state = useAppState();
  const dispatch = useDispatch();
  const selected = state.selectedDaypart;

  return (
    <div>
      <label htmlFor='daypart-range'>
        {selected === null ? 'All hours' : DaypartLabel.format(selected)}
      </label>
      <input
        id='daypart-range'
        max={23}
        min={0}
        onChange={(e) => {
          dispatch({ 'daypart': Number(e.target.value), 'type': 'SET_DAYPART' });
        }}
        step={1}
        type='range'
        value={selected ?? 0}
      />
      {selected !== null && (
        <button
          onClick={() => { dispatch({ 'daypart': null, 'type': 'SET_DAYPART' }); }}
          type='button'
        >
          All hours
        </button>
      )}
    </div>
  );
}

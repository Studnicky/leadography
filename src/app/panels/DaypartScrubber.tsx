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
    <div className='absolute bottom-3 left-3 z-10 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--surface)]/90 backdrop-blur-sm border border-[var(--border)] shadow-lg'>
      <label htmlFor='daypart-range' className='text-[11px] font-mono text-[var(--foreground)] min-w-[80px]'>
        {selected === null ? 'All hours' : DaypartLabel.format(selected)}
      </label>
      <input
        id='daypart-range'
        className='w-32 accent-[var(--primary)]'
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
          className='text-[11px] font-mono text-[var(--foreground-muted)] hover:text-[var(--foreground)] transition-colors'
          onClick={() => { dispatch({ 'daypart': null, 'type': 'SET_DAYPART' }); }}
          type='button'
        >
          ×
        </button>
      )}
    </div>
  );
}

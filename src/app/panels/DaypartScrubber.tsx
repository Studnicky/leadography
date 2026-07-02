/**
 * DaypartScrubber — local-hour filter control (0–23) for the map.
 *
 * Client-side filter over already-streamed pockets. Dispatches SET_DAYPART
 * to set or clear the selectedDaypart in AppState. No worker round-trip.
 *
 * @module
 */

import { MapOverlayControl } from '../map/MapOverlayControl.js';
import { useAppSelector } from '../react/useAppSelector.js';
import { useDispatch } from '../react/useDispatch.js';
import { Button } from '../ui/button.js';

class DaypartLabel {
  static format(hour: number): string {
    const result = `${String(hour).padStart(2, '0')}:00 local`;
    return result;
  }
}

export function DaypartScrubber(): React.JSX.Element {
  const selected = useAppSelector((s) => { const result = s.selectedDaypart; return result; });
  const dispatch = useDispatch();

  return (
    <MapOverlayControl position='left'>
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
        <Button
          variant='ghost'
          className='h-auto p-0 text-[11px] font-mono text-[var(--foreground-muted)] hover:text-[var(--foreground)] hover:bg-transparent transition-colors'
          onClick={() => { dispatch({ 'daypart': null, 'type': 'SET_DAYPART' }); }}
          type='button'
        >
          ×
        </Button>
      )}
    </MapOverlayControl>
  );
}

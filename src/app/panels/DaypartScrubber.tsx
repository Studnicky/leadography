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
import { DualSlider } from '../ui/DualSlider.js';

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
      <span id='daypart-range-label' className='type-value min-w-[80px]'>
        {selected === null ? 'All hours' : DaypartLabel.format(selected)}
      </span>
      <DualSlider
        aria-labelledby='daypart-range-label'
        className='w-32'
        max={23}
        min={0}
        onValueChange={(values) => {
          const [hour] = values;
          if (hour !== undefined) {
            dispatch({ 'daypart': hour, 'type': 'SET_DAYPART' });
          }
        }}
        step={1}
        thumbLabels={['Local hour']}
        value={[selected ?? 0]}
      />
      {selected !== null && (
        <Button
          variant='ghost'
          className='h-auto p-0 type-value hover:text-[var(--foreground)]! hover:bg-transparent transition-colors'
          onClick={() => { dispatch({ 'daypart': null, 'type': 'SET_DAYPART' }); }}
          type='button'
        >
          ×
        </Button>
      )}
    </MapOverlayControl>
  );
}

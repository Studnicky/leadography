import type { StagePhaseType } from '../app/machine/StagePhaseType.js';
import type { MapViewportGeometry } from './MapViewportGeometry.js';

type MapDateWindowType = {
  readonly 'end': number | null;
  readonly 'key': string;
  readonly 'property': string | null;
  readonly 'start': number | null;
};

type MapLodType = {
  readonly 'geohashPrecisions': readonly number[];
  readonly 'markerPrecision': number | null;
  readonly 'recordEligible': boolean;
  readonly 'recordState': 'entering' | 'exiting' | 'hidden' | 'visible';
};

type MapRenderContextType = {
  readonly 'datasetGeneration': number;
  readonly 'dateWindow': MapDateWindowType;
  readonly 'filterKey': string;
  readonly 'lod': MapLodType;
  readonly 'mapMode': '2d' | '3d';
  readonly 'recordCount': number;
  readonly 'stagePhase': StagePhaseType;
  readonly 'viewport': ReturnType<typeof MapViewportGeometry.fromViewState>;
};

type MapQueryContextType = {
  readonly 'datasetGeneration': number;
  readonly 'dateWindowKey': string;
  readonly 'filterKey': string;
  readonly 'mapMode': '2d' | '3d';
  readonly 'requestSeq': number;
  readonly 'viewportKey': string;
};

type MapDateWindowInputType = {
  readonly 'end': number | null;
  readonly 'property': string | null;
  readonly 'start': number | null;
};

type MapRenderContextInputType = {
  readonly 'datasetGeneration': number;
  readonly 'dateWindow': MapDateWindowInputType;
  readonly 'filterKey': string;
  readonly 'lod': MapLodType;
  readonly 'mapMode': '2d' | '3d';
  readonly 'recordCount': number;
  readonly 'stagePhase': StagePhaseType;
  readonly 'viewport': ReturnType<typeof MapViewportGeometry.fromViewState>;
};

function keyOfDateWindow(window: MapDateWindowInputType): string {
  const result = [window.property ?? '', window.start ?? '', window.end ?? ''].join('|');
  return result;
}

export class MapRenderContext {

  static create(input: MapRenderContextInputType): MapRenderContextType {
    return {
      'datasetGeneration': input.datasetGeneration,
      'dateWindow': {
        'end': input.dateWindow.end,
        'key': keyOfDateWindow(input.dateWindow),
        'property': input.dateWindow.property,
        'start': input.dateWindow.start
      },
      'filterKey': input.filterKey,
      'lod': input.lod,
      'mapMode': input.mapMode,
      'recordCount': input.recordCount,
      'stagePhase': input.stagePhase,
      'viewport': input.viewport
    };
  }

  static dateWindowKeyOf(window: MapDateWindowInputType): string {
    const result = keyOfDateWindow(window);
    return result;
  }

  static queryContextOf(renderContext: MapRenderContextType, requestSeq: number): MapQueryContextType {
    return {
      'datasetGeneration': renderContext.datasetGeneration,
      'dateWindowKey': renderContext.dateWindow.key,
      'filterKey': renderContext.filterKey,
      'mapMode': renderContext.mapMode,
      'requestSeq': requestSeq,
      'viewportKey': renderContext.viewport.key
    };
  }

  static sameQueryContext(first: MapQueryContextType, second: MapQueryContextType): boolean {
    return first.datasetGeneration === second.datasetGeneration
      && first.dateWindowKey === second.dateWindowKey
      && first.filterKey === second.filterKey
      && first.mapMode === second.mapMode
      && first.requestSeq === second.requestSeq
      && first.viewportKey === second.viewportKey;
  }

}

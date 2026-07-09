/**
 * TuningConfig - config path read and patch helpers for the tuning panel.
 *
 * @module
 */

import type { ConfigEntity } from '../../schemas/config/ConfigEntity.js';
import type { SchemaIntrospect } from '../../schemas/SchemaIntrospect.js';
import type { AppEventType } from '../machine/AppEvent.js';

export class TuningConfig {
  static read(config: ConfigEntity.Type, path: string): boolean | number | string {
    const segments = path.split('.');
    let current: unknown = config;
    for (const segment of segments) {
      if (current === null || typeof current !== 'object') {
        return '';
      }
      current = (current as Record<string, unknown>)[segment];
    }
    if (typeof current === 'number' || typeof current === 'boolean' || typeof current === 'string') {
      return current;
    }
    return '';
  }

  static patchSignal(
    signals: ConfigEntity.Type['signals'],
    signalKey: keyof ConfigEntity.Type['signals'],
    subKey: 'enabled' | 'weight',
    value: boolean | number
  ): ConfigEntity.Type['signals'] {
    const current = signals[signalKey];
    const next = subKey === 'enabled'
      ? { 'enabled': value as boolean, 'weight': current.weight }
      : { 'enabled': current.enabled, 'weight': value as number };
    return { ...signals, [signalKey]: next };
  }

  static set(
    path: string,
    value: boolean | number | string,
    currentConfig: ConfigEntity.Type
  ): Extract<AppEventType, { 'type': 'SET_CONFIG' }> {
    const segments = path.split('.');

    if (segments.length === 3) {
      const signalKey = segments[1] as keyof ConfigEntity.Type['signals'];
      const subKey = segments[2] as 'enabled' | 'weight';
      return {
        'config': { 'signals': TuningConfig.patchSignal(currentConfig.signals, signalKey, subKey, value as boolean | number) },
        'type': 'SET_CONFIG'
      };
    }

    if (segments.length === 1) {
      return { 'config': { 'vectorCollection': value as string }, 'type': 'SET_CONFIG' };
    }

    const groupKey = segments[0] ?? '';
    const fieldKey = segments[1] ?? '';
    const fieldPatch: Record<string, boolean | number | string> = {};
    fieldPatch[fieldKey] = value;
    const configPatch: Record<string, Record<string, boolean | number | string>> = {};
    configPatch[groupKey] = fieldPatch;
    return { 'config': configPatch, 'type': 'SET_CONFIG' };
  }

  static setDual(
    groupKey: string,
    minFieldKey: string,
    maxFieldKey: string,
    minValue: number,
    maxValue: number
  ): Extract<AppEventType, { 'type': 'SET_CONFIG' }> {
    const fieldPatch: Record<string, number> = {};
    fieldPatch[minFieldKey] = minValue;
    fieldPatch[maxFieldKey] = maxValue;
    return { 'config': { [groupKey]: fieldPatch }, 'type': 'SET_CONFIG' };
  }

  static numStep(ctrl: Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>): number {
    if (ctrl.step !== undefined) {
      return ctrl.step;
    }
    return ctrl.max !== undefined && ctrl.max <= 1 ? 0.01 : 1;
  }

  static isRateField(path: string, ctrl: Extract<SchemaIntrospect.ControlType, { 'type': 'number' }>): boolean {
    if (path === 'sourceEval.baselineMax') {
      return false;
    }
    return ctrl.max !== undefined && ctrl.max <= 1;
  }
}

/**
 * AppRuntimeContext — React context carrying the single AppRuntime instance.
 *
 * @module
 */

import { createContext } from 'react';

import type { AppRuntime } from '../runtime/AppRuntime.js';

export const AppRuntimeContext = createContext<AppRuntime | null>(null);

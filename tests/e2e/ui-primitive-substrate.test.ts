/**
 * ui-primitive-substrate.test.ts — guards KIT-1 UI primitive contracts.
 *
 * Run: npx tsx --test tests/e2e/ui-primitive-substrate.test.ts
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { ActionButton } from '../../src/app/templates/action/ActionButton.js';
import { ContextualHelp } from '../../src/app/templates/disclosure/ContextualHelp.js';
import { TechnicalDetail } from '../../src/app/templates/disclosure/TechnicalDetail.js';
import { FeedbackMessage } from '../../src/app/templates/feedback/FeedbackMessage.js';
import { CommandSearchFrame } from '../../src/app/templates/form/CommandSearchFrame.js';
import { FieldFrame } from '../../src/app/templates/form/FieldFrame.js';
import { Checkbox } from '../../src/app/ui/checkbox.js';
import { ControlDensity } from '../../src/app/ui/ControlDensity.js';
import { DualSlider } from '../../src/app/ui/DualSlider.js';
import { HelpTooltip } from '../../src/app/ui/HelpTooltip.js';
import { Input } from '../../src/app/ui/input.js';
import { SelectTrigger } from '../../src/app/ui/SelectTrigger.js';
import { Switch } from '../../src/app/ui/switch.js';
import { TabsTrigger } from '../../src/app/ui/TabsTrigger.js';
import { Textarea } from '../../src/app/ui/textarea.js';

const uiFiles = [
  'CollapsibleTrigger.tsx',
  'DialogContent.tsx',
  'DialogTrigger.tsx',
  'DropdownMenuContent.tsx',
  'DropdownMenuTrigger.tsx',
  'DualSlider.tsx',
  'SelectContent.tsx',
  'SelectTrigger.tsx',
  'TabsTrigger.tsx',
  'TooltipContent.tsx',
  'TooltipTrigger.tsx',
  'checkbox.tsx',
  'input.tsx',
  'switch.tsx',
  'textarea.tsx'
];
const appFilesWithoutNativeTitle = [
  'map/MapStatRail.tsx',
  'panels/AnomalyPanel.tsx',
  'panels/AskPanel.tsx',
  'panels/DataGapPanel.tsx',
  'panels/DateRangeScrubber.tsx',
  'panels/DemoDataPanel.tsx',
  'panels/DrilldownPanel.tsx',
  'panels/EvidenceView.tsx',
  'panels/ExperimentsPanel.tsx',
  'panels/MyrmPanel.tsx',
  'panels/PocketsPanel.tsx',
  'panels/SchemaMappingPanel.tsx',
  'panels/TimelinePanel.tsx',
  'panels/TuningPanel.tsx'
];

function readUiFile(fileName: string): string {
  const result = readFileSync(new URL(`../../src/app/ui/${fileName}`, import.meta.url), 'utf8');
  return result;
}

function readAppFile(fileName: string): string {
  const result = readFileSync(new URL(`../../src/app/${fileName}`, import.meta.url), 'utf8');
  return result;
}

test('Radix and DOM wrappers that compose refs use React.forwardRef', () => {
  for (const fileName of uiFiles) {
    assert.ok(readUiFile(fileName).includes('React.forwardRef'), `${fileName} should forward refs`);
  }
});

test('primitive substrate exposes compact density and help/action/form templates', () => {
  assert.equal(ControlDensity.button.iconCompact, 'size-7');
  assert.equal(ControlDensity.input.rail, 'h-6 px-2 py-0.5 text-xs');
  assert.equal(ControlDensity.select.table, 'h-7 px-2 py-1 text-xs');
  assert.ok(ActionButton);
  assert.ok(ContextualHelp);
  assert.ok(CommandSearchFrame);
  assert.ok(FeedbackMessage);
  assert.ok(FieldFrame);
  assert.ok(HelpTooltip);
  assert.ok(TechnicalDetail);
});

test('control wrappers import and expose the hardened primitives', () => {
  assert.ok(Checkbox);
  assert.ok(DualSlider);
  assert.ok(Input);
  assert.ok(SelectTrigger);
  assert.ok(Switch);
  assert.ok(TabsTrigger);
  assert.ok(Textarea);
});

test('owned primitive files avoid native title-only help and mixed local .js imports', () => {
  const checkedFiles = ['MultiSelect.tsx', 'HelpTooltip.tsx', ...uiFiles];

  for (const fileName of checkedFiles) {
    const source = readUiFile(fileName);
    assert.equal(source.includes('title='), false, `${fileName} should not use native title help`);
    assert.equal(source.includes("from './") && source.includes(".js'"), false, `${fileName} should use UI-local extensionless imports`);
  }
});

test('curated app surfaces avoid native title-only help after the accessibility sweep', () => {
  for (const fileName of appFilesWithoutNativeTitle) {
    const source = readAppFile(fileName);
    assert.equal(/<[a-z][^>]*\btitle=/.test(source), false, `${fileName} should not use native title help`);
  }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RetryBudget } from '../../src/orchestration/RetryBudget.js';

test('RetryBudget.advance increments while the retry budget remains available', () => {
  assert.equal(RetryBudget.advance(0, 3, 'deferred reattribution', 'upload-1'), 1);
  assert.equal(RetryBudget.advance(2, 3, 'deferred reattribution', 'upload-1'), 3);
});

test('RetryBudget.advance throws once the retry budget is exhausted', () => {
  assert.throws(
    () => { RetryBudget.advance(3, 3, 'deferred reattribution', 'upload-9'); },
    /deferred reattribution exceeded 3 retries for uploadId=upload-9/
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutocompleteOptionId,
  getNextAutocompleteIndex,
  resolveActiveOptionSection,
  shouldShowAutocompleteKeyboardHint,
} from './autocompleteKeyboardHelpers.ts';

test('getNextAutocompleteIndex handles empty lists, wrap-around arrows, and Home/End', () => {
  assert.equal(getNextAutocompleteIndex(-1, 0, 'ArrowDown'), -1);
  assert.equal(getNextAutocompleteIndex(-1, 4, 'ArrowDown'), 0);
  assert.equal(getNextAutocompleteIndex(0, 4, 'ArrowDown'), 1);
  assert.equal(getNextAutocompleteIndex(3, 4, 'ArrowDown'), 0);

  assert.equal(getNextAutocompleteIndex(-1, 4, 'ArrowUp'), 3);
  assert.equal(getNextAutocompleteIndex(0, 4, 'ArrowUp'), 3);
  assert.equal(getNextAutocompleteIndex(2, 4, 'ArrowUp'), 1);

  assert.equal(getNextAutocompleteIndex(2, 4, 'Home'), 0);
  assert.equal(getNextAutocompleteIndex(1, 4, 'End'), 3);
});

test('buildAutocompleteOptionId returns stable IDs for valid indices and undefined otherwise', () => {
  assert.equal(buildAutocompleteOptionId('desktop-listbox', 0), 'desktop-listbox-option-0');
  assert.equal(buildAutocompleteOptionId('desktop-listbox', 5), 'desktop-listbox-option-5');
  assert.equal(buildAutocompleteOptionId('desktop-listbox', -1), undefined);
  assert.equal(buildAutocompleteOptionId('', 0), undefined);
});

test('resolveActiveOptionSection maps global index cleanly across categories, brands, and products', () => {
  assert.equal(resolveActiveOptionSection(-1, 2, 2, 4), null);
  assert.equal(resolveActiveOptionSection(0, 2, 2, 4), 'category');
  assert.equal(resolveActiveOptionSection(1, 2, 2, 4), 'category');
  assert.equal(resolveActiveOptionSection(2, 2, 2, 4), 'brand');
  assert.equal(resolveActiveOptionSection(3, 2, 2, 4), 'brand');
  assert.equal(resolveActiveOptionSection(4, 2, 2, 4), 'product');
  assert.equal(resolveActiveOptionSection(7, 2, 2, 4), 'product');
  assert.equal(resolveActiveOptionSection(8, 2, 2, 4), null);
});

test('shouldShowAutocompleteKeyboardHint reflects dropdown visibility and result count', () => {
  assert.equal(shouldShowAutocompleteKeyboardHint(true, true, 3), true);
  assert.equal(shouldShowAutocompleteKeyboardHint(false, true, 3), false);
  assert.equal(shouldShowAutocompleteKeyboardHint(true, false, 3), false);
  assert.equal(shouldShowAutocompleteKeyboardHint(true, true, 0), false);
});

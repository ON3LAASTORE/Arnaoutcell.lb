import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPlayThrottledSound,
  getHapticAudioToggleCopy,
  getHapticSoundSpec,
  HAPTIC_CLICK_THROTTLE_MS,
  parseStoredHapticAudioPref,
  serializeHapticAudioPref,
  shouldPlayClickSoundForTarget,
} from './hapticAudioHelpers';

test('parseStoredHapticAudioPref defaults to false and accepts truthy strings', () => {
  assert.equal(parseStoredHapticAudioPref(null), false);
  assert.equal(parseStoredHapticAudioPref(undefined), false);
  assert.equal(parseStoredHapticAudioPref(''), false);
  assert.equal(parseStoredHapticAudioPref('0'), false);
  assert.equal(parseStoredHapticAudioPref('false'), false);
  assert.equal(parseStoredHapticAudioPref('1'), true);
  assert.equal(parseStoredHapticAudioPref('true'), true);
  assert.equal(parseStoredHapticAudioPref('ON'), true);
});

test('serializeHapticAudioPref round-trips cleanly', () => {
  assert.equal(parseStoredHapticAudioPref(serializeHapticAudioPref(true)), true);
  assert.equal(parseStoredHapticAudioPref(serializeHapticAudioPref(false)), false);
});

test('getHapticSoundSpec keeps subtle safe volume and valid timings', () => {
  for (const kind of ['click', 'cartAdd', 'toggleOn'] as const) {
    const spec = getHapticSoundSpec(kind);
    assert.equal(spec.kind, kind);
    assert.ok(spec.tones.length >= 1);
    for (const tone of spec.tones) {
      assert.ok(tone.peakGain > 0 && tone.peakGain <= 0.08, `${kind} peakGain should stay subtle`);
      assert.ok(tone.startFreqHz > 100 && tone.startFreqHz < 4000);
      assert.ok(tone.endFreqHz > 100 && tone.endFreqHz < 4000);
      assert.ok(tone.durationSec > 0 && tone.durationSec <= 0.25);
      assert.ok(tone.startDelaySec >= 0);
      assert.ok(tone.attackSec > 0 && tone.attackSec < tone.durationSec);
    }
  }
  assert.equal(getHapticSoundSpec('cartAdd').tones.length, 2);
});

test('shouldPlayClickSoundForTarget filters interactive vs suppressed elements', () => {
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'BUTTON' }), true);
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'button', disabled: true }), false);
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'BUTTON', ariaDisabled: 'true' }), false);
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'BUTTON', dataSound: 'none' }), false);
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'BUTTON', dataSound: 'cart' }), false);
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'BUTTON', dataSound: 'toggle' }), false);
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'A', href: '/products' }), true);
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'A', href: '' }), false);
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'DIV', role: 'button' }), true);
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'DIV', role: 'tab' }), true);
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'DIV' }), false);
  assert.equal(shouldPlayClickSoundForTarget({ tagName: 'INPUT' }), false);
});

test('canPlayThrottledSound enforces minimum gap', () => {
  assert.equal(canPlayThrottledSound(0, 1000), true);
  assert.equal(canPlayThrottledSound(1000, 1000 + HAPTIC_CLICK_THROTTLE_MS - 1), false);
  assert.equal(canPlayThrottledSound(1000, 1000 + HAPTIC_CLICK_THROTTLE_MS), true);
  assert.equal(canPlayThrottledSound(1000, 1000 + 250), true);
});

test('getHapticAudioToggleCopy returns localized EN and AR copy', () => {
  const enOff = getHapticAudioToggleCopy('en', false);
  const enOn = getHapticAudioToggleCopy('en', true);
  const arOff = getHapticAudioToggleCopy('ar', false);
  const arOn = getHapticAudioToggleCopy('ar', true);

  assert.notEqual(enOff.ariaLabel, enOn.ariaLabel);
  assert.notEqual(arOff.ariaLabel, arOn.ariaLabel);
  assert.match(arOff.ariaLabel, /تفعيل/);
  assert.match(arOn.ariaLabel, /إيقاف/);
});

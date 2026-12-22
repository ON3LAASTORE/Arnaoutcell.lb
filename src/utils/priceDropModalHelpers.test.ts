import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computePriceDropTargetOptions,
  detectLikelyContactChannel,
  formatAlertTriggerLabel,
  resolveCustomOrPresetTargetPrice,
  validateContactForChannel,
} from './priceDropModalHelpers';

describe('priceDropModalHelpers', () => {
  it('detects email vs phone inputs accurately', () => {
    assert.equal(detectLikelyContactChannel(''), null);
    assert.equal(detectLikelyContactChannel('   '), null);
    assert.equal(detectLikelyContactChannel('buyer@example.com'), 'email');
    assert.equal(detectLikelyContactChannel('+961 70 773 067'), 'phone');
    assert.equal(detectLikelyContactChannel('03123456'), 'phone');
    assert.equal(detectLikelyContactChannel('70-111-222'), 'phone');
    assert.equal(detectLikelyContactChannel('12345'), null);
    assert.equal(detectLikelyContactChannel('hello'), null);
  });

  it('validates email and phone contacts and suggests switching channels on mismatch', () => {
    const validEmail = validateContactForChannel('email', '  Shopper@Mail.COM ');
    assert.equal(validEmail.valid, true);
    assert.equal(validEmail.normalizedValue, 'shopper@mail.com');
    assert.equal(validEmail.suggestedChannel, undefined);

    const phoneInEmail = validateContactForChannel('email', '+961 70 773 067');
    assert.equal(phoneInEmail.valid, false);
    assert.equal(phoneInEmail.suggestedChannel, 'phone');
    assert.match(phoneInEmail.errorEn || '', /phone/i);

    const validPhone = validateContactForChannel('phone', '70 555 666');
    assert.equal(validPhone.valid, true);
    assert.equal(validPhone.normalizedValue, '+961 70 555 666');

    const emailInPhone = validateContactForChannel('phone', 'deal@example.com');
    assert.equal(emailInPhone.valid, false);
    assert.equal(emailInPhone.suggestedChannel, 'email');
    assert.match(emailInPhone.errorEn || '', /email/i);

    const invalidBoth = validateContactForChannel('email', 'abc');
    assert.equal(invalidBoth.valid, false);
    assert.equal(invalidBoth.suggestedChannel, undefined);
  });

  it('computes discount preset options with rounded target prices', () => {
    const options = computePriceDropTargetOptions(1200);
    assert.equal(options.length, 5);
    assert.deepEqual(
      options.map((o) => o.percent),
      [0, 5, 10, 15, 20]
    );
    assert.equal(options[0].targetPrice, undefined);
    assert.equal(options[0].labelEn, 'Any drop');
    assert.equal(options[2].targetPrice, 1080);
    assert.equal(options[4].targetPrice, 960);
  });

  it('resolves preset vs custom target prices cleanly', () => {
    assert.equal(
      resolveCustomOrPresetTargetPrice({
        activePrice: 1000,
        isCustomMode: false,
        customTargetPrice: '',
        selectedDiscountPercent: 0,
      }),
      undefined
    );
    assert.equal(
      resolveCustomOrPresetTargetPrice({
        activePrice: 1000,
        isCustomMode: false,
        customTargetPrice: '',
        selectedDiscountPercent: 15,
      }),
      850
    );
    assert.equal(
      resolveCustomOrPresetTargetPrice({
        activePrice: 1000,
        isCustomMode: true,
        customTargetPrice: '899.50',
        selectedDiscountPercent: 15,
      }),
      899.5
    );
    assert.ok(
      Number.isNaN(
        resolveCustomOrPresetTargetPrice({
          activePrice: 1000,
          isCustomMode: true,
          customTargetPrice: 'not-a-price',
          selectedDiscountPercent: 0,
        })
      )
    );
  });

  it('formats bilingual alert trigger labels with USD formatting', () => {
    assert.equal(
      formatAlertTriggerLabel({ subscribedPrice: 1299, targetPrice: 1100, lang: 'en' }),
      '≤ $1,100'
    );
    assert.equal(
      formatAlertTriggerLabel({ subscribedPrice: 1299, lang: 'en' }),
      'Below $1,299'
    );
    assert.equal(
      formatAlertTriggerLabel({ subscribedPrice: 1299, lang: 'ar' }),
      'أقل من $1,299'
    );
  });
});

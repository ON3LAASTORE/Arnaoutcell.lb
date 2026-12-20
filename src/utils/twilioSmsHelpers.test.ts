import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderStatusSmsBody,
  buildSmsCooldownKey,
  getTwilioPublicConfigSummary,
  maskTwilioSender,
  normalizePhoneToE164,
  readTwilioConfigFromEnv,
  sanitizeOrderIdForSms,
  sanitizeOrderStatusForSms,
} from './twilioSmsHelpers';

test('normalizePhoneToE164 normalizes Lebanese and international numbers accurately', () => {
  assert.equal(normalizePhoneToE164('70 773 067'), '+96170773067');
  assert.equal(normalizePhoneToE164('03 123 456'), '+9613123456');
  assert.equal(normalizePhoneToE164('+961 70 773 067'), '+96170773067');
  assert.equal(normalizePhoneToE164('0096170773067'), '+96170773067');
  assert.equal(normalizePhoneToE164('+1 (415) 555-2671'), '+14155552671');
  assert.equal(normalizePhoneToE164('123'), null);
  assert.equal(normalizePhoneToE164('abc'), null);
  assert.equal(normalizePhoneToE164(''), null);
});

test('sanitizeOrderIdForSms and sanitizeOrderStatusForSms enforce strict allowlists', () => {
  assert.equal(sanitizeOrderIdForSms(' oaa-2027-1001 '), 'OAA-2027-1001');
  assert.equal(sanitizeOrderIdForSms('OAA/../../etc'), null);
  assert.equal(sanitizeOrderIdForSms('ab'), null);

  assert.equal(sanitizeOrderStatusForSms('OUT_FOR_DELIVERY'), 'out_for_delivery');
  assert.equal(sanitizeOrderStatusForSms('delivered'), 'delivered');
  assert.equal(sanitizeOrderStatusForSms('hacked_status'), null);
});

test('readTwilioConfigFromEnv and getTwilioPublicConfigSummary never leak credentials', () => {
  const unset = readTwilioConfigFromEnv({});
  assert.equal(unset.configured, false);
  assert.deepEqual(getTwilioPublicConfigSummary(unset), {
    configured: false,
    mode: 'preview',
    fromNumberMasked: null,
  });

  const live = readTwilioConfigFromEnv({
    TWILIO_ACCOUNT_SID: 'AC1234567890abcdef',
    TWILIO_AUTH_TOKEN: 'secret-token-value',
    TWILIO_FROM_NUMBER: '+15005550006',
  });
  assert.equal(live.configured, true);
  const summary = getTwilioPublicConfigSummary(live);
  assert.equal(summary.configured, true);
  assert.equal(summary.mode, 'live');
  assert.equal(summary.fromNumberMasked, '••• ••• 006');
  assert.equal(JSON.stringify(summary).includes('secret-token-value'), false);
  assert.equal(JSON.stringify(summary).includes('AC1234567890abcdef'), false);
});

test('maskTwilioSender masks phone numbers and Messaging Service SIDs cleanly', () => {
  assert.equal(maskTwilioSender('', 'MG1234567890ABCD'), 'MSG-SVC ••••ABCD');
  assert.equal(maskTwilioSender('+96170773067', ''), '+961 •• ••• 067');
  assert.equal(maskTwilioSender('', ''), null);
});

test('buildOrderStatusSmsBody builds EN and AR templates and rejects unsafe tracking URLs', () => {
  const en = buildOrderStatusSmsBody({
    orderId: 'OAA-2027-1001',
    status: 'out_for_delivery',
    lang: 'en',
    trackingUrl: 'https://onalaastore.com/track-order?foo=bar',
  });
  assert.match(en.body, /ON ALAA STORE: Order OAA-2027-1001/);
  assert.match(en.body, /out for delivery/);
  assert.match(en.body, /https:\/\/onalaastore\.com\/track-order/);
  assert.equal(en.encoding, 'GSM-7');
  assert.ok(en.segmentCount >= 1);

  const arUnsafe = buildOrderStatusSmsBody({
    orderId: 'OAA-2027-1002',
    status: 'delivered',
    lang: 'ar',
    trackingUrl: 'javascript:alert(1)',
  });
  assert.match(arUnsafe.body, /OAA-2027-1002/);
  assert.match(arUnsafe.body, /تم تسليمه بنجاح/);
  assert.equal(arUnsafe.body.includes('javascript:'), false);
  assert.equal(arUnsafe.encoding, 'UCS-2');
});

test('buildSmsCooldownKey normalizes order ID for dedupe', () => {
  assert.equal(
    buildSmsCooldownKey('oaa-2027-1001', 'delivered', '+96170773067'),
    'OAA-2027-1001::delivered::+96170773067'
  );
});

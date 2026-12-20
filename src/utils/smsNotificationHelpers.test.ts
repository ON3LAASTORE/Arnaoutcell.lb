import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldTriggerDeliverySms,
  normalizeLebanonPhoneForSms,
  maskPhoneNumberForDisplay,
  calculateSmsMetrics,
  buildDeliverySmsSimulation,
  parseStoredSmsNotifications,
  upsertSmsNotification,
} from './smsNotificationHelpers';

test('shouldTriggerDeliverySms fires strictly when transitioning from pending/active states to delivered', () => {
  assert.equal(shouldTriggerDeliverySms('new', 'delivered'), true);
  assert.equal(shouldTriggerDeliverySms('confirmed', 'delivered'), true);
  assert.equal(shouldTriggerDeliverySms('preparing', 'delivered'), true);
  assert.equal(shouldTriggerDeliverySms('ready_for_delivery', 'delivered'), true);
  assert.equal(shouldTriggerDeliverySms('out_for_delivery', 'delivered'), true);

  assert.equal(shouldTriggerDeliverySms('delivered', 'delivered'), false);
  assert.equal(shouldTriggerDeliverySms('cancelled', 'delivered'), false);
  assert.equal(shouldTriggerDeliverySms('returned', 'delivered'), false);
  assert.equal(shouldTriggerDeliverySms('new', 'out_for_delivery'), false);
  assert.equal(shouldTriggerDeliverySms('confirmed', 'cancelled'), false);
});

test('normalizeLebanonPhoneForSms formats Lebanese and international phone numbers consistently', () => {
  assert.equal(normalizeLebanonPhoneForSms('70 773 067'), '+961 70 773 067');
  assert.equal(normalizeLebanonPhoneForSms('03123456'), '+961 3 123 456');
  assert.equal(normalizeLebanonPhoneForSms('+961 71 999 888'), '+961 71 999 888');
  assert.equal(normalizeLebanonPhoneForSms('96176555444'), '+961 76 555 444');
  assert.equal(normalizeLebanonPhoneForSms('+1 555 234 5678'), '+1 555 234 5678');
  assert.equal(normalizeLebanonPhoneForSms(''), '+961 70 000 000');
});

test('maskPhoneNumberForDisplay masks middle digits while retaining country code and suffix', () => {
  assert.equal(maskPhoneNumberForDisplay('70 773 067'), '+961 •• ••• 067');
  assert.equal(maskPhoneNumberForDisplay('+961 71 999 888'), '+961 •• ••• 888');
  assert.equal(maskPhoneNumberForDisplay('+1 555 234 5678'), '••• ••• 678');
});

test('calculateSmsMetrics uses GSM-7 160/153 for English and UCS-2 70/67 for Arabic', () => {
  const shortEn = calculateSmsMetrics('Hello world');
  assert.equal(shortEn.encoding, 'GSM-7');
  assert.equal(shortEn.segmentCount, 1);

  const longEn = calculateSmsMetrics('A'.repeat(170));
  assert.equal(longEn.encoding, 'GSM-7');
  assert.equal(longEn.segmentCount, 2);

  const shortAr = calculateSmsMetrics('تم تسليم طلبك بنجاح');
  assert.equal(shortAr.encoding, 'UCS-2');
  assert.equal(shortAr.segmentCount, 1);

  const longAr = calculateSmsMetrics('م'.repeat(85));
  assert.equal(longAr.encoding, 'UCS-2');
  assert.equal(longAr.segmentCount, 2);
});

test('buildDeliverySmsSimulation builds complete bilingual delivery SMS metadata', () => {
  const sms = buildDeliverySmsSimulation(
    {
      id: 'OAA-2027-1099',
      customer: {
        fullName: 'Karim Haddad',
        phone: '70 111 222',
        cityArea: 'Chouf',
        addressLine: 'Main Road',
      },
      items: [
        {
          productId: 'p1',
          productName: 'iPhone 16 Pro Max',
          brand: 'Apple',
          price: 1200,
          quantity: 1,
          image: '',
        },
        {
          productId: 'p2',
          productName: 'Anker Cable',
          brand: 'Anker',
          price: 20,
          quantity: 2,
          image: '',
        },
      ],
      total: 1240,
    },
    {
      previousStatus: 'out_for_delivery',
      sentAtIso: '2026-12-18T14:55:00.000Z',
    }
  );

  assert.ok(sms.id.startsWith('SMS-'));
  assert.equal(sms.orderId, 'OAA-2027-1099');
  assert.equal(sms.recipientPhone, '+961 70 111 222');
  assert.equal(sms.previousStatus, 'out_for_delivery');
  assert.equal(sms.newStatus, 'delivered');
  assert.equal(sms.channel, 'sms_simulation');
  assert.equal(sms.deliveryStatus, 'simulated_sent');
  assert.match(sms.messageEn, /Hi Karim/);
  assert.match(sms.messageEn, /OAA-2027-1099/);
  assert.match(sms.messageEn, /3 items, \$1240/);
  assert.match(sms.messageEn, /in Chouf/);
  assert.match(sms.messageEn, /70 773 067/);
  assert.match(sms.messageAr, /مرحباً Karim/);
  assert.match(sms.messageAr, /OAA-2027-1099/);
  assert.ok(sms.enCharCount > 0 && sms.enSegments >= 1);
  assert.ok(sms.arCharCount > 0 && sms.arSegments >= 1);
});

test('parseStoredSmsNotifications and upsertSmsNotification handle corruption, dedupe, and max cap', () => {
  assert.deepEqual(parseStoredSmsNotifications(null), []);
  assert.deepEqual(parseStoredSmsNotifications('{bad-json'), []);

  const base = buildDeliverySmsSimulation(
    {
      id: 'OAA-1',
      customer: { fullName: 'A', phone: '70111222', cityArea: 'Beirut', addressLine: 'St' },
      items: [],
      total: 100,
    },
    { sentAtIso: '2026-12-18T10:00:00.000Z' }
  );
  const second = { ...base, id: 'SMS-2', orderId: 'OAA-2' };
  const third = { ...base, id: 'SMS-3', orderId: 'OAA-3' };

  let list = upsertSmsNotification([], base, 2);
  list = upsertSmsNotification(list, second, 2);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, 'SMS-2');

  // Re-inserting existing ID moves it to front without duplicating
  list = upsertSmsNotification(list, base, 2);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, base.id);

  // Max cap drops oldest
  list = upsertSmsNotification(list, third, 2);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, 'SMS-3');
  assert.equal(list[1].id, base.id);

  const roundTrip = parseStoredSmsNotifications(JSON.stringify(list));
  assert.equal(roundTrip.length, 2);
  assert.equal(roundTrip[0].orderId, 'OAA-3');
});

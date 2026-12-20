import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWarrantySummaryCopyText,
  classifyWarrantyInput,
  computeImeiLuhnCheckDigit,
  formatImeiSegments,
  parseRecentWarrantyLookups,
  sanitizeVerificationInput,
  upsertRecentWarrantyLookup,
  validateImei,
} from './imeiWarrantyHelpers';

test('sanitizeVerificationInput collapses spaced/dashed IMEIs while keeping Order ID and SKU hyphens', () => {
  assert.equal(sanitizeVerificationInput('  35-693803-564380-9  '), '356938035643809');
  assert.equal(sanitizeVerificationInput('4901 5420 3237 518'), '490154203237518');
  assert.equal(sanitizeVerificationInput('#OAA-2027-1001'), 'OAA-2027-1001');
  assert.equal(sanitizeVerificationInput('  ANK-737-24K  '), 'ANK-737-24K');
  assert.equal(sanitizeVerificationInput('   '), '');
});

test('computeImeiLuhnCheckDigit and validateImei accurately validate GSMA 15-digit IMEIs', () => {
  assert.equal(computeImeiLuhnCheckDigit('35693803564380'), 9);
  assert.equal(computeImeiLuhnCheckDigit('49015420323751'), 8);
  assert.equal(computeImeiLuhnCheckDigit('12345'), null);

  const valid = validateImei('35-693803-564380-9');
  assert.equal(valid.isImeiCandidate, true);
  assert.equal(valid.isValid, true);
  assert.equal(valid.tac, '35693803');
  assert.equal(valid.serialSegment, '564380');
  assert.equal(valid.checkDigit, 9);
  assert.equal(valid.expectedCheckDigit, 9);
  assert.equal(valid.errorCode, 'none');

  const badChecksum = validateImei('356938035643800');
  assert.equal(badChecksum.isImeiCandidate, true);
  assert.equal(badChecksum.isValid, false);
  assert.equal(badChecksum.checkDigit, 0);
  assert.equal(badChecksum.expectedCheckDigit, 9);
  assert.equal(badChecksum.errorCode, 'invalid_checksum');

  const shortDigits = validateImei('35693803564380');
  assert.equal(shortDigits.isImeiCandidate, true);
  assert.equal(shortDigits.isValid, false);
  assert.equal(shortDigits.errorCode, 'not_15_digits');
  assert.equal(shortDigits.expectedCheckDigit, 9);

  const sku = validateImei('ANK-737-24K');
  assert.equal(sku.isImeiCandidate, false);
  assert.equal(sku.isValid, false);
});

test('classifyWarrantyInput routes IMEIs, Order IDs, and Serial/SKU codes cleanly', () => {
  assert.equal(classifyWarrantyInput(''), 'empty');
  assert.equal(classifyWarrantyInput('OAA-2027-1001'), 'order_id');
  assert.equal(classifyWarrantyInput('#ARN-2026-445'), 'order_id');
  assert.equal(classifyWarrantyInput('356938035643809'), 'imei_valid');
  assert.equal(classifyWarrantyInput('356938035643801'), 'imei_invalid_checksum');
  assert.equal(classifyWarrantyInput('195949038221'), 'serial_or_sku');
  assert.equal(classifyWarrantyInput('ANK-737-24K'), 'serial_or_sku');
});

test('formatImeiSegments formats valid 15-digit IMEIs with GSMA separators', () => {
  assert.equal(formatImeiSegments('356938035643809'), '35-693803-564380-9');
  assert.equal(formatImeiSegments('195949038221'), '195949038221');
});

test('buildWarrantySummaryCopyText formats bilingual summaries with all required fields', () => {
  const en = buildWarrantySummaryCopyText({
    query: 'OAA-2027-1001',
    productName: 'iPhone 16 Pro Max',
    status: 'active',
    statusLabel: 'Valid',
    warrantyMonths: 12,
    startDateLabel: 'Jan 1, 2026',
    expiryDateLabel: 'Jan 1, 2027',
    remainingLabel: '14 days left',
    lang: 'en',
  });
  assert.match(en, /ON ALAA STORE/);
  assert.match(en, /OAA-2027-1001/);
  assert.match(en, /iPhone 16 Pro Max/);
  assert.match(en, /70 773 067/);

  const ar = buildWarrantySummaryCopyText({
    query: '356938035643809',
    imeiFormatted: '35-693803-564380-9',
    productName: 'Samsung Galaxy S25 Ultra',
    status: 'coverage_info_only',
    statusLabel: 'تغطية معتمدة',
    warrantyMonths: 12,
    startDateLabel: 'عند التسليم',
    expiryDateLabel: 'يُحدد عند الفاتورة',
    remainingLabel: '12 شهراً',
    lang: 'ar',
  });
  assert.match(ar, /ملخص التحقق الرسمي من الكفالة/);
  assert.match(ar, /35-693803-564380-9/);
});

test('parseRecentWarrantyLookups and upsertRecentWarrantyLookup handle malformed input, dedupe, and capping', () => {
  assert.deepEqual(parseRecentWarrantyLookups(null), []);
  assert.deepEqual(parseRecentWarrantyLookups('{bad json'), []);

  const seeded = upsertRecentWarrantyLookup([], {
    query: '195949038221',
    inputKind: 'serial_or_sku',
    statusLabelEn: 'Valid Policy',
    statusLabelAr: 'تغطية معتمدة',
    checkedAtIso: '2026-12-18T10:00:00.000Z',
  });
  assert.equal(seeded.length, 1);

  const promoted = upsertRecentWarrantyLookup(
    upsertRecentWarrantyLookup(seeded, {
      query: 'ANK-737-24K',
      inputKind: 'serial_or_sku',
      statusLabelEn: 'Valid Policy',
      statusLabelAr: 'تغطية معتمدة',
      checkedAtIso: '2026-12-18T10:01:00.000Z',
    }),
    {
      query: '195949038221',
      inputKind: 'serial_or_sku',
      statusLabelEn: 'Valid',
      statusLabelAr: 'سارية',
      checkedAtIso: '2026-12-18T10:02:00.000Z',
    }
  );
  assert.equal(promoted.length, 2);
  assert.equal(promoted[0].query, '195949038221');
  assert.equal(promoted[0].statusLabelEn, 'Valid');

  let capped = promoted;
  for (let i = 0; i < 8; i++) {
    capped = upsertRecentWarrantyLookup(
      capped,
      {
        query: `CODE-${i}`,
        inputKind: 'serial_or_sku',
        statusLabelEn: 'Checked',
        statusLabelAr: 'تم الفحص',
        checkedAtIso: '2026-12-18T10:05:00.000Z',
      },
      5
    );
  }
  assert.equal(capped.length, 5);
  assert.equal(capped[0].query, 'CODE-7');
});

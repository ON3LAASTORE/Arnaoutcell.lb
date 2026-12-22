import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_DESIGNATED_ADMIN_EMAIL,
  buildAdminPathForTab,
  extractAdminRedirectTarget,
  isEmailInAdminAllowlist,
  isUidInAdminAllowlist,
  mapFirebaseAuthError,
  parseEnvAllowlist,
  readAllowedAdminEmails,
  readAllowedAdminUids,
  readDesignatedAdminEmail,
  resolveAdminRouteGate,
  resolveAdminTabFromPath,
  resolveFirebaseAdminLoginEmail,
  sanitizeInternalAdminRedirectPath,
} from './firebaseAuthHelpers';

test('resolveFirebaseAdminLoginEmail maps AlAA (case-insensitive) and direct admin emails', () => {
  assert.equal(resolveFirebaseAdminLoginEmail('AlAA'), DEFAULT_DESIGNATED_ADMIN_EMAIL);
  assert.equal(resolveFirebaseAdminLoginEmail('alaa'), DEFAULT_DESIGNATED_ADMIN_EMAIL);
  assert.equal(resolveFirebaseAdminLoginEmail('  ALAA  '), DEFAULT_DESIGNATED_ADMIN_EMAIL);
  assert.equal(
    resolveFirebaseAdminLoginEmail('AlAA', 'owner@customstore.lb'),
    'owner@customstore.lb'
  );
  assert.equal(
    resolveFirebaseAdminLoginEmail('OptimaTech.LB@gmail.com'),
    'optimatech.lb@gmail.com'
  );
  assert.equal(resolveFirebaseAdminLoginEmail(''), null);
  assert.equal(resolveFirebaseAdminLoginEmail('   '), null);
  assert.equal(resolveFirebaseAdminLoginEmail('invalid username'), null);
});

test('readDesignatedAdminEmail falls back safely when override or env var is empty/invalid', () => {
  assert.equal(readDesignatedAdminEmail(), DEFAULT_DESIGNATED_ADMIN_EMAIL);
  assert.equal(readDesignatedAdminEmail('not-an-email'), DEFAULT_DESIGNATED_ADMIN_EMAIL);
  assert.equal(readDesignatedAdminEmail('  Admin.Boss@OnAlaaStore.com '), 'admin.boss@onalaastore.com');
});

test('allowlist helpers normalize casing/whitespace and reject unauthorized accounts', () => {
  assert.deepEqual(
    parseEnvAllowlist('  Owner@Example.COM , , second@example.com, owner@example.com '),
    ['owner@example.com', 'second@example.com']
  );
  assert.deepEqual(parseEnvAllowlist(' UID_1 , UID_2, UID_1 ', false), ['UID_1', 'UID_2']);

  const emails = readAllowedAdminEmails(' Extra.Admin@Domain.LB , invalid-entry ');
  assert.equal(emails.includes('optimatech.lb@gmail.com'), true);
  assert.equal(emails.includes('alaa@onalaastore.com'), true);
  assert.equal(emails.includes('extra.admin@domain.lb'), true);
  assert.equal(emails.includes('invalid-entry'), false);

  assert.equal(
    isEmailInAdminAllowlist('  OPTIMATECH.LB@GMAIL.COM  '),
    true
  );
  assert.equal(
    isEmailInAdminAllowlist('  extra.admin@domain.lb ', 'extra.admin@domain.lb'),
    true
  );
  assert.equal(
    isEmailInAdminAllowlist('random.shopper@gmail.com', 'extra.admin@domain.lb'),
    false
  );
  assert.equal(isEmailInAdminAllowlist(''), false);

  assert.deepEqual(readAllowedAdminUids('uid-a, uid-b'), ['uid-a', 'uid-b']);
  assert.equal(isUidInAdminAllowlist('  uid-a  ', 'uid-a, uid-b'), true);
  assert.equal(isUidInAdminAllowlist('uid-c', 'uid-a, uid-b'), false);
});

test('redirect helpers preserve safe /admin routes and block open redirects', () => {
  assert.equal(extractAdminRedirectTarget('/admin'), '/admin');
  assert.equal(extractAdminRedirectTarget('/admin/'), '/admin');
  assert.equal(extractAdminRedirectTarget('/admin/dashboard'), '/admin/dashboard');
  assert.equal(extractAdminRedirectTarget('/admin/orders?foo=bar'), '/admin/orders');
  assert.equal(extractAdminRedirectTarget('%2Fadmin%2Fproducts'), '/admin/products');
  assert.equal(extractAdminRedirectTarget('/admin/login'), '/admin/login');

  // Open-redirect and non-admin paths must be rejected
  assert.equal(extractAdminRedirectTarget('//evil.com/admin'), null);
  assert.equal(extractAdminRedirectTarget('https://evil.com/admin'), null);
  assert.equal(extractAdminRedirectTarget('http://evil.com/admin'), null);
  assert.equal(extractAdminRedirectTarget('javascript:alert(1)'), null);
  assert.equal(extractAdminRedirectTarget('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(extractAdminRedirectTarget('/admin\\evil.com'), null);
  assert.equal(extractAdminRedirectTarget('/products'), null);
  assert.equal(extractAdminRedirectTarget('/'), null);

  assert.equal(sanitizeInternalAdminRedirectPath('https://evil.com'), '/admin');
  assert.equal(sanitizeInternalAdminRedirectPath('//evil.com/admin'), '/admin');
  assert.equal(sanitizeInternalAdminRedirectPath('/admin/settings'), '/admin/settings');

  assert.equal(resolveAdminTabFromPath('/admin/dashboard'), 'overview');
  assert.equal(resolveAdminTabFromPath('/admin/orders'), 'orders');
  assert.equal(resolveAdminTabFromPath('/admin/activity-log'), 'activity_log');
  assert.equal(resolveAdminTabFromPath('/admin/social-marketing'), 'social_marketing');
  assert.equal(resolveAdminTabFromPath('/admin/login'), null);
  assert.equal(resolveAdminTabFromPath('/admin/unknown'), null);
  assert.equal(buildAdminPathForTab('overview'), '/admin/dashboard');
  assert.equal(buildAdminPathForTab('orders'), '/admin/orders');
});

test('mapFirebaseAuthError returns clear actionable EN/AR messages for Firebase Auth codes', () => {
  const invalidCred = mapFirebaseAuthError({ code: 'auth/invalid-credential' });
  assert.equal(invalidCred.code, 'auth/invalid-credential');
  assert.equal(invalidCred.messageEn.includes('Firebase Console'), true);

  const opDisabled = mapFirebaseAuthError({ code: 'auth/operation-not-allowed' });
  assert.equal(opDisabled.messageEn.includes('disabled in Firebase Console'), true);

  const unauthDomain = mapFirebaseAuthError({ code: 'auth/unauthorized-domain' });
  assert.equal(unauthDomain.messageEn.includes('Authorized domains'), true);

  const popupBlocked = mapFirebaseAuthError({ code: 'auth/popup-blocked' });
  assert.equal(popupBlocked.messageEn.includes('Redirect Sign-In'), true);

  const disabledUser = mapFirebaseAuthError({ code: 'auth/user-disabled' });
  assert.equal(disabledUser.messageEn.includes('disabled'), true);

  const rateLimited = mapFirebaseAuthError({ code: 'auth/too-many-requests' });
  assert.equal(rateLimited.messageEn.includes('Too many failed'), true);

  const unknown = mapFirebaseAuthError(new Error('unexpected'));
  assert.equal(unknown.code, 'auth/unknown');
});

test('resolveAdminRouteGate blocks unauthenticated and unauthorized access cleanly', () => {
  assert.equal(resolveAdminRouteGate(false, true), 'loading');
  assert.equal(resolveAdminRouteGate(false, true, true), 'loading');
  assert.equal(resolveAdminRouteGate(false, false), 'login');
  assert.equal(resolveAdminRouteGate(false, false, true), 'denied');
  assert.equal(resolveAdminRouteGate(true, true), 'dashboard');
  assert.equal(resolveAdminRouteGate(true, false), 'dashboard');
  assert.equal(resolveAdminRouteGate(true, false, true), 'dashboard');
});

test('AdminContext, AdminLogin, and AdminPage contain no hardcoded credentials or DEMO_USERS', () => {
  const contextSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AdminContext.tsx'), 'utf-8');
  const loginSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/admin/AdminLogin.tsx'), 'utf-8');
  const pageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/AdminPage.tsx'), 'utf-8');

  assert.equal(contextSrc.includes('DEMO_USERS'), false);
  assert.equal(contextSrc.includes('getAuth'), true);
  assert.equal(contextSrc.includes('signInWithEmailAndPassword'), true);
  assert.equal(contextSrc.includes('onAuthStateChanged'), true);
  assert.equal(contextSrc.includes('signOut'), true);
  assert.equal(pageSrc.includes('onAuthStateChanged'), true);
  assert.equal(loginSrc.includes('AIza'), false);
  assert.equal(contextSrc.includes('AIza'), false);
});

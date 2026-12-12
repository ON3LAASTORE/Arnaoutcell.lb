import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_DESIGNATED_ADMIN_EMAIL,
  mapFirebaseAuthError,
  readDesignatedAdminEmail,
  resolveAdminRouteGate,
  resolveFirebaseAdminLoginEmail,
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

test('mapFirebaseAuthError returns clear actionable EN/AR messages for Firebase Auth codes', () => {
  const invalidCred = mapFirebaseAuthError({ code: 'auth/invalid-credential' });
  assert.equal(invalidCred.code, 'auth/invalid-credential');
  assert.equal(invalidCred.messageEn.includes('Firebase Console'), true);

  const opDisabled = mapFirebaseAuthError({ code: 'auth/operation-not-allowed' });
  assert.equal(opDisabled.messageEn.includes('Email/Password sign-in is disabled'), true);

  const disabledUser = mapFirebaseAuthError({ code: 'auth/user-disabled' });
  assert.equal(disabledUser.messageEn.includes('disabled'), true);

  const rateLimited = mapFirebaseAuthError({ code: 'auth/too-many-requests' });
  assert.equal(rateLimited.messageEn.includes('Too many failed'), true);

  const unknown = mapFirebaseAuthError(new Error('unexpected'));
  assert.equal(unknown.code, 'auth/unknown');
});

test('resolveAdminRouteGate blocks unauthenticated dashboard access and routes to login', () => {
  assert.equal(resolveAdminRouteGate(false, true), 'loading');
  assert.equal(resolveAdminRouteGate(false, false), 'login');
  assert.equal(resolveAdminRouteGate(true, true), 'dashboard');
  assert.equal(resolveAdminRouteGate(true, false), 'dashboard');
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

import {
  User as FirebaseUser,
  getAuth,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
} from 'firebase/firestore';
import { db, firebaseApp, handleFirestoreError, OperationType } from '../firebase';
import { AdminRole, AdminUser, FirestoreAdminProfile, FirestoreUserProfile } from '../types';
import {
  buildAdminFirestoreUserPayload,
  buildAlaaFirestoreUserPayload,
  getEffectivePermissions,
  isBootstrappedAdminEmail,
  normalizeAdminUserProfile,
  resolvePortalDirectoryUser,
  resolvePortalUserEmailFromUsername,
  SUPER_ADMIN_PERMISSIONS,
} from '../utils/adminPermissionHelpers';
import {
  isEmailInAdminAllowlist,
  isUidInAdminAllowlist,
  readDesignatedAdminEmail,
} from '../utils/firebaseAuthHelpers';
import {
  isFirestoreInQuotaCooldown,
  isFirestoreQuotaExceededError,
  markFirestoreQuotaExceeded,
} from '../utils/firestoreQuotaHelpers';

const USERS_COLLECTION = 'users';
const ADMINS_COLLECTION = 'admins';
const ALAA_ADMIN_DOC_ID = 'admin-alaa';
const ALAA_USER_DOC_ID = 'user-alaa';

const STAFF_ROLES = new Set<string>([
  'super_admin',
  'product_manager',
  'order_manager',
  'inventory_manager',
]);

function mapDocToAdminProfile(
  snapId: string,
  uid: string,
  data: Partial<FirestoreUserProfile> | Partial<FirestoreAdminProfile>
): FirestoreAdminProfile | null {
  if (!data || !data.role || !data.email || !STAFF_ROLES.has(data.role)) {
    return null;
  }

  const role = data.role as AdminRole;
  return {
    id: data.id || snapId,
    uid: data.uid || uid,
    username: data.username || data.email.split('@')[0] || 'admin',
    name: data.name || data.username || 'Authorized Admin',
    email: data.email,
    role,
    permissions: Array.isArray(data.permissions)
      ? data.permissions
      : getEffectivePermissions({ role }),
    isActive: data.isActive ?? true,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export interface FirestoreAdminAccessLookup {
  profile: FirestoreAdminProfile | null;
  isNonAdminCustomer: boolean;
}

/**
 * Fetches the authenticated user's RBAC profile from `users/{uid}` and `admins/{uid}`
 * and flags non-staff customer documents so they cannot access the Admin Portal.
 */
export async function lookupFirestoreAdminAccess(
  uid: string
): Promise<FirestoreAdminAccessLookup> {
  if (!uid || isFirestoreInQuotaCooldown()) {
    return { profile: null, isNonAdminCustomer: false };
  }

  let sawNonAdminCustomerDoc = false;

  for (const collectionName of [USERS_COLLECTION, ADMINS_COLLECTION]) {
    const path = `${collectionName}/${uid}`;
    try {
      const snap = await getDoc(doc(db, collectionName, uid));
      if (!snap.exists()) {
        continue;
      }
      const rawData = snap.data() as Partial<FirestoreUserProfile>;
      const mapped = mapDocToAdminProfile(snap.id, uid, rawData);
      if (mapped) {
        return { profile: mapped, isNonAdminCustomer: false };
      }
      if (collectionName === USERS_COLLECTION && rawData?.role === 'customer') {
        sawNonAdminCustomerDoc = true;
      }
    } catch (err) {
      if (isFirestoreQuotaExceededError(err)) {
        markFirestoreQuotaExceeded();
        return { profile: null, isNonAdminCustomer: false };
      }
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        continue;
      }
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  return { profile: null, isNonAdminCustomer: sawNonAdminCustomerDoc };
}

/**
 * Fetches the authenticated user's RBAC profile from `users/{uid}` first,
 * falling back to `admins/{uid}` for backward compatibility.
 */
export async function fetchFirestoreAdminProfile(
  uid: string
): Promise<FirestoreAdminProfile | null> {
  const { profile } = await lookupFirestoreAdminAccess(uid);
  return profile;
}

/**
 * Writes/synchronizes Alaa's Super Admin + Full Stock RBAC profile across both
 * `users/{uid}` (enforced by inventory Firestore security rules) and `admins/{uid}`.
 */
export async function syncProvisionedAlaaAdminProfile(
  linkedUid?: string
): Promise<boolean> {
  const auth = getAuth(firebaseApp);
  if (!auth.currentUser || isFirestoreInQuotaCooldown()) {
    return false;
  }

  const nowIso = new Date().toISOString();
  const designatedAdminEmail = readDesignatedAdminEmail();
  const currentEmailLower = auth.currentUser.email?.toLowerCase() || '';
  const isAlaaSession =
    currentEmailLower === 'alaa@onalaastore.com' ||
    currentEmailLower === designatedAdminEmail;
  const effectiveUid = isAlaaSession
    ? linkedUid || auth.currentUser.uid
    : ALAA_USER_DOC_ID;

  const userDocIds = Array.from(
    new Set(
      [
        ...(isAlaaSession && linkedUid ? [linkedUid] : []),
        ALAA_USER_DOC_ID,
      ].filter(Boolean)
    )
  );
  const adminDocIds = Array.from(
    new Set(
      [
        ...(isAlaaSession && linkedUid ? [linkedUid] : []),
        ALAA_ADMIN_DOC_ID,
      ].filter(Boolean)
    )
  );

  try {
    for (const docId of userDocIds) {
      const ref = doc(db, USERS_COLLECTION, docId);
      const existingSnap = await getDoc(ref);
      const existingCreatedAt =
        existingSnap.exists() && typeof existingSnap.data()?.createdAt === 'string'
          ? String(existingSnap.data().createdAt)
          : nowIso;
      const payload = buildAlaaFirestoreUserPayload(effectiveUid, {
        docId,
        createdAt: existingCreatedAt,
        nowIso,
      });
      await setDoc(ref, payload, { merge: true });
    }

    for (const docId of adminDocIds) {
      const ref = doc(db, ADMINS_COLLECTION, docId);
      const existingSnap = await getDoc(ref);
      const existingCreatedAt =
        existingSnap.exists() && typeof existingSnap.data()?.createdAt === 'string'
          ? String(existingSnap.data().createdAt)
          : nowIso;
      const payload = buildAlaaFirestoreUserPayload(effectiveUid, {
        docId,
        createdAt: existingCreatedAt,
        nowIso,
      });
      await setDoc(ref, payload, { merge: true });
    }
    return true;
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
      return false;
    }
    const code = (err as { code?: string })?.code;
    if (code === 'permission-denied') {
      return false;
    }
    console.warn('Notice: could not sync Alaa profile in Firestore:', err);
    return false;
  }
}

/**
 * Ensures any signed-in bootstrapped Super Admin (`optimatech.lb@gmail.com` or `alaa@onalaastore.com` / VITE_ADMIN_EMAIL)
 * has a synchronized `users/{uid}` and `admins/{uid}` RBAC document containing `role: "super_admin"`
 * and `"full_stock"` in `permissions` so strict inventory security rules allow writes/deletes.
 */
export async function syncSignedInSuperAdminProfile(
  fbUser: FirebaseUser
): Promise<boolean> {
  if (!fbUser?.uid || isFirestoreInQuotaCooldown()) {
    return false;
  }

  const emailLower = (fbUser.email || '').toLowerCase();
  const designatedAdminEmail = readDesignatedAdminEmail();
  if (emailLower === 'alaa@onalaastore.com' || emailLower === designatedAdminEmail) {
    return syncProvisionedAlaaAdminProfile(fbUser.uid);
  }

  if (!isBootstrappedAdminEmail(emailLower)) {
    return false;
  }

  const nowIso = new Date().toISOString();
  const basePayload: FirestoreUserProfile = buildAdminFirestoreUserPayload(fbUser.uid, {
    email: emailLower,
    name: fbUser.displayName || '3Laa Hassan',
    nowIso,
  });

  try {
    for (const collectionName of [USERS_COLLECTION, ADMINS_COLLECTION]) {
      const ref = doc(db, collectionName, fbUser.uid);
      const snap = await getDoc(ref);
      const createdAt =
        snap.exists() && typeof snap.data()?.createdAt === 'string'
          ? String(snap.data().createdAt)
          : nowIso;
      await setDoc(ref, { ...basePayload, createdAt }, { merge: true });
    }
    return true;
  } catch (err) {
    if (isFirestoreQuotaExceededError(err)) {
      markFirestoreQuotaExceeded();
      return false;
    }
    const code = (err as { code?: string })?.code;
    if (code === 'permission-denied') {
      return false;
    }
    console.warn('Notice: could not sync owner RBAC profile in Firestore:', err);
    return false;
  }
}

/**
 * Authenticates via Firebase Authentication Email/Password (`signInWithEmailAndPassword`),
 * mapping portal username `AlAA` (or another username/full email) to the designated admin email.
 */
export async function signInWithResolvedPortalFirebaseAccount(
  usernameOrEmail: string,
  password: string
): Promise<FirebaseUser> {
  const email = resolvePortalUserEmailFromUsername(usernameOrEmail);
  if (!email) {
    throw Object.assign(new Error('Invalid administrator email or username.'), {
      code: 'auth/invalid-email',
    });
  }
  if (!password) {
    throw Object.assign(new Error('Password is required.'), {
      code: 'auth/missing-password',
    });
  }

  const auth = getAuth(firebaseApp);
  const credential = await signInWithEmailAndPassword(auth, email, password);
  return credential.user;
}

export function buildAdminUserFromFirebaseUser(
  fbUser: FirebaseUser,
  firestoreProfile?: FirestoreAdminProfile | null
): AdminUser | null {
  if (firestoreProfile && firestoreProfile.isActive === false) {
    return null;
  }

  const emailLower = (fbUser.email || '').trim().toLowerCase();
  const designatedAdminEmail = readDesignatedAdminEmail();
  const isAlaaEmail =
    emailLower === 'alaa@onalaastore.com' || emailLower === designatedAdminEmail;
  const isPrimaryOwner =
    emailLower === 'optimatech.lb@gmail.com' ||
    emailLower === 'admin@arnaoutcell.com' ||
    emailLower === 'admin@onalaastore.com';
  const isAllowlistedAdmin =
    isEmailInAdminAllowlist(fbUser.email) || isUidInAdminAllowlist(fbUser.uid);

  if (firestoreProfile && firestoreProfile.isActive !== false) {
    return normalizeAdminUserProfile({
      id: fbUser.uid,
      username: firestoreProfile.username,
      name: firestoreProfile.name,
      role: firestoreProfile.role,
      email: firestoreProfile.email || fbUser.email || '',
      permissions: firestoreProfile.permissions,
    });
  }

  if (isAlaaEmail) {
    const alaaTemplate = resolvePortalDirectoryUser('Alaa');
    return normalizeAdminUserProfile({
      id: fbUser.uid,
      username: alaaTemplate?.username || 'Alaa',
      name: fbUser.displayName || alaaTemplate?.name || 'Alaa',
      role: 'super_admin',
      email: fbUser.email || designatedAdminEmail,
      permissions: [...SUPER_ADMIN_PERMISSIONS],
    });
  }

  if (isPrimaryOwner || isAllowlistedAdmin) {
    return normalizeAdminUserProfile({
      id: fbUser.uid,
      username: emailLower ? emailLower.split('@')[0] || 'admin' : 'admin',
      name: fbUser.displayName || 'Authorized Admin',
      role: 'super_admin',
      email: fbUser.email || 'optimatech.lb@gmail.com',
      permissions: [...SUPER_ADMIN_PERMISSIONS],
    });
  }

  // Non-bootstrapped Firebase accounts without an active staff profile in Firestore are denied portal access
  return null;
}

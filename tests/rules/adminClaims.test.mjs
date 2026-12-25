import { readFileSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from "firebase/firestore";
import { deleteObject, getBytes, ref, uploadBytes } from "firebase/storage";

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "demo-portal-rules";
const STORAGE_BUCKET = `${PROJECT_ID}.appspot.com`;

// Matches the verified admin email allowlist in firestore.rules and storage.rules
const ADMIN_EMAIL = "optimatech.lb@gmail.com";

let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
    },
    storage: {
      rules: readFileSync("storage.rules", "utf8"),
    },
  });
});

afterEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  await testEnv.cleanup();
});

function adminContext(uid = "admin-1") {
  return testEnv.authenticatedContext(uid, {
    email: ADMIN_EMAIL,
    email_verified: true,
  });
}

function unverifiedAdminEmailContext(uid = "spoof-1") {
  return testEnv.authenticatedContext(uid, {
    email: ADMIN_EMAIL,
    email_verified: false,
  });
}

function userContext(uid = "user-1", email = "customer@example.com") {
  return testEnv.authenticatedContext(uid, {
    email,
    email_verified: true,
  });
}

function guestContext() {
  return testEnv.unauthenticatedContext();
}

function validProductPayload(id, overrides = {}) {
  return {
    id,
    name: "Apple iPhone 16 Pro Max",
    brand: "Apple",
    category: "Phones",
    sku: "APL-IP16PM-256",
    price: 1249,
    stock: 10,
    images: ["https://example.com/iphone.webp"],
    description: "Official warranty smartphone.",
    isPublished: true,
    ...overrides,
  };
}

function validOrderPayload(id, overrides = {}) {
  return {
    id,
    customer: {
      fullName: "Alice Example",
      phone: "+96170123456",
    },
    items: [
      {
        productId: "p1",
        productName: "Apple iPhone 16 Pro Max",
        quantity: 1,
        price: 1249,
      },
    ],
    subtotal: 1249,
    total: 1249,
    paymentMethod: "cash_on_delivery",
    status: "new",
    ...overrides,
  };
}

describe("Firestore rules — ALAA STORE access control", () => {
  it("allows public reads on /products and /categories, blocks non-admin and unverified writes", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "products/p1"), validProductPayload("p1"));
      await setDoc(doc(ctx.firestore(), "categories/c1"), { id: "c1", name: "Phones" });
    });

    const guestDb = guestContext().firestore();
    const userDb = userContext().firestore();
    const unverifiedDb = unverifiedAdminEmailContext().firestore();
    const adminDb = adminContext().firestore();

    await assertSucceeds(getDoc(doc(guestDb, "products/p1")));
    await assertSucceeds(getDoc(doc(guestDb, "categories/c1")));

    await assertFails(setDoc(doc(guestDb, "products/p2"), validProductPayload("p2")));
    await assertFails(setDoc(doc(userDb, "products/p2"), validProductPayload("p2")));
    await assertFails(setDoc(doc(unverifiedDb, "products/p2"), validProductPayload("p2")));
    await assertFails(updateDoc(doc(userDb, "categories/c1"), { name: "Hacked" }));

    await assertSucceeds(setDoc(doc(adminDb, "products/p2"), validProductPayload("p2")));
    await assertSucceeds(deleteDoc(doc(adminDb, "products/p2")));
  });

  it("enforces schema & ownership on /orders creates and restricts updates/deletes properly", async () => {
    const aliceDb = userContext("alice", "alice@example.com").firestore();
    const bobDb = userContext("bob", "bob@example.com").firestore();
    const adminDb = adminContext().firestore();

    await assertSucceeds(
      setDoc(doc(aliceDb, "orders/o1"), validOrderPayload("o1", { userId: "alice" }))
    );

    // Spoofed userId must fail
    await assertFails(
      setDoc(doc(bobDb, "orders/o2"), validOrderPayload("o2", { userId: "alice" }))
    );

    // Non-admin cannot change order total
    await assertFails(updateDoc(doc(aliceDb, "orders/o1"), { total: 1 }));
    // Owner can cancel their own `new` order (status-only diff)
    await assertSucceeds(updateDoc(doc(aliceDb, "orders/o1"), { status: "cancelled" }));

    // Admin can read, update, and delete orders
    await assertSucceeds(getDoc(doc(adminDb, "orders/o1")));
    await assertSucceeds(updateDoc(doc(adminDb, "orders/o1"), { total: 1200 }));
    await assertSucceeds(deleteDoc(doc(adminDb, "orders/o1")));
  });

  it("authorizes admins listed in /admins/{uid} and denies unlisted collections", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "admins/role-admin"), {
        username: "manager",
        email: "manager@example.com",
        role: "product_manager",
        permissions: ["manage_products"],
      });
    });

    const roleAdminDb = userContext("role-admin", "manager@example.com").firestore();
    const userDb = userContext().firestore();
    const adminDb = adminContext().firestore();

    await assertSucceeds(
      setDoc(doc(roleAdminDb, "products/p3"), validProductPayload("p3"))
    );

    // Default-deny catch-all blocks unlisted paths even for admins
    await assertFails(getDoc(doc(userDb, "secretAudit/a1")));
    await assertFails(setDoc(doc(adminDb, "secretAudit/a1"), { v: 1 }));
    await assertFails(setDoc(doc(adminDb, "adminSettings/global"), { v: 1 }));
  });

  it("allows only verified admins to read /adminAuditLogs and blocks all client writes", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "adminAuditLogs/log-1"), {
        action: "GRANT_ADMIN",
        targetUid: "user-1",
        actor: "cli-script",
      });
    });

    const guestDb = guestContext().firestore();
    const userDb = userContext().firestore();
    const unverifiedDb = unverifiedAdminEmailContext().firestore();
    const adminDb = adminContext().firestore();

    await assertSucceeds(getDoc(doc(adminDb, "adminAuditLogs/log-1")));
    await assertFails(getDoc(doc(guestDb, "adminAuditLogs/log-1")));
    await assertFails(getDoc(doc(userDb, "adminAuditLogs/log-1")));
    await assertFails(getDoc(doc(unverifiedDb, "adminAuditLogs/log-1")));

    // All client writes must fail, even for verified admins
    await assertFails(
      setDoc(doc(adminDb, "adminAuditLogs/log-2"), {
        action: "REVOKE_ADMIN",
        targetUid: "user-1",
        actor: "client",
      })
    );
    await assertFails(
      updateDoc(doc(adminDb, "adminAuditLogs/log-1"), { reason: "tampered" })
    );
    await assertFails(deleteDoc(doc(adminDb, "adminAuditLogs/log-1")));
  });
});

describe("Storage rules — ALAA STORE media security", () => {
  const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

  it("allows public reads on /products media and restricts uploads/deletes to verified admins", async () => {
    const guestStorage = guestContext().storage(STORAGE_BUCKET);
    const userStorage = userContext().storage(STORAGE_BUCKET);
    const unverifiedStorage = unverifiedAdminEmailContext().storage(STORAGE_BUCKET);
    const adminStorage = adminContext().storage(STORAGE_BUCKET);

    const adminRef = ref(adminStorage, "products/p1/hero.png");
    await assertSucceeds(
      uploadBytes(adminRef, pngBytes, { contentType: "image/png" })
    );

    await assertSucceeds(getBytes(ref(guestStorage, "products/p1/hero.png")));

    await assertFails(
      uploadBytes(ref(userStorage, "products/p1/bad.png"), pngBytes, {
        contentType: "image/png",
      })
    );
    await assertFails(
      uploadBytes(ref(unverifiedStorage, "products/p1/spoof.png"), pngBytes, {
        contentType: "image/png",
      })
    );

    // Reject SVG/script uploads even for admins
    await assertFails(
      uploadBytes(
        ref(adminStorage, "products/p1/script.svg"),
        new TextEncoder().encode("<svg></svg>"),
        { contentType: "image/svg+xml" }
      )
    );

    await assertFails(deleteObject(ref(userStorage, "products/p1/hero.png")));
    await assertSucceeds(deleteObject(adminRef));
  });

  it("allows admin image uploads under /assets/** and denies unlisted paths", async () => {
    const userStorage = userContext().storage(STORAGE_BUCKET);
    const adminStorage = adminContext().storage(STORAGE_BUCKET);

    const assetRef = ref(adminStorage, "assets/banners/hero.webp");
    await assertFails(
      uploadBytes(ref(userStorage, "assets/banners/hero.webp"), pngBytes, {
        contentType: "image/webp",
      })
    );
    await assertSucceeds(
      uploadBytes(assetRef, pngBytes, { contentType: "image/webp" })
    );

    // Default-deny fallback blocks arbitrary paths even for admins
    await assertFails(
      uploadBytes(ref(adminStorage, "admin-uploads/draft.webp"), pngBytes, {
        contentType: "image/webp",
      })
    );
  });
});

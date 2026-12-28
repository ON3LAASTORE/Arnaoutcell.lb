import { readFileSync } from "node:fs";
import { after, afterEach, before, describe, it } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { deleteObject, getBytes, listAll, ref, uploadBytes } from "firebase/storage";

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
    paymentMethod: "cod",
    status: "new",
    ...overrides,
  };
}

describe("Firestore rules — ALAA STORE access control", () => {
  it("allows public get on /test/connection only", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "test/connection"), { ok: true });
    });
    const guestDb = guestContext().firestore();
    await assertSucceeds(getDoc(doc(guestDb, "test/connection")));
    await assertFails(setDoc(doc(guestDb, "test/connection"), { ok: false }));
  });

  it("allows public reads on /products and /categories, review-only customer updates, and blocks unauthorized writes", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "products/p1"), validProductPayload("p1"));
      await setDoc(doc(ctx.firestore(), "categories/c1"), { id: "c1", name: "Phones" });
    });

    const guestDb = guestContext().firestore();
    const userDb = userContext().firestore();
    const unverifiedDb = unverifiedAdminEmailContext().firestore();
    const adminDb = adminContext().firestore();

    await assertSucceeds(getDoc(doc(guestDb, "products/p1")));
    await assertSucceeds(getDocs(collection(guestDb, "products")));
    await assertSucceeds(getDoc(doc(guestDb, "categories/c1")));
    await assertSucceeds(getDocs(collection(guestDb, "categories")));

    // Customer can update review fields only
    await assertSucceeds(
      updateDoc(doc(userDb, "products/p1"), {
        reviews: [{ author: "Sam", rating: 5, comment: "Great!" }],
        rating: 5,
        reviewCount: 1,
      })
    );
    await assertFails(updateDoc(doc(userDb, "products/p1"), { price: 1 }));

    await assertFails(setDoc(doc(guestDb, "products/p2"), validProductPayload("p2")));
    await assertFails(setDoc(doc(userDb, "products/p2"), validProductPayload("p2")));
    await assertFails(setDoc(doc(unverifiedDb, "products/p2"), validProductPayload("p2")));
    await assertFails(updateDoc(doc(userDb, "categories/c1"), { name: "Hacked" }));
    await assertFails(deleteDoc(doc(userDb, "categories/c1")));

    // Invalid product payload rejected even for admin
    await assertFails(
      setDoc(doc(adminDb, "products/p-bad"), validProductPayload("p-bad", { price: -5 }))
    );

    await assertSucceeds(setDoc(doc(adminDb, "products/p2"), validProductPayload("p2")));
    await assertSucceeds(updateDoc(doc(adminDb, "products/p2"), { stock: 25 }));
    await assertSucceeds(deleteDoc(doc(adminDb, "products/p2")));
    await assertSucceeds(setDoc(doc(adminDb, "categories/c2"), { id: "c2", name: "Audio" }));
    await assertSucceeds(deleteDoc(doc(adminDb, "categories/c2")));
  });

  it("enforces schema, ownership, and list isolation on /orders", async () => {
    const guestDb = guestContext().firestore();
    const aliceDb = userContext("alice", "alice@example.com").firestore();
    const bobDb = userContext("bob", "bob@example.com").firestore();
    const adminDb = adminContext().firestore();

    await assertSucceeds(
      setDoc(doc(aliceDb, "orders/o1"), validOrderPayload("o1", { userId: "alice" }))
    );
    // Guest order creation without userId succeeds
    await assertSucceeds(setDoc(doc(guestDb, "orders/o-guest"), validOrderPayload("o-guest")));
    // Spoofed userId or extra shadow field must fail
    await assertFails(
      setDoc(doc(bobDb, "orders/o2"), validOrderPayload("o2", { userId: "alice" }))
    );
    await assertFails(
      setDoc(doc(aliceDb, "orders/o3"), validOrderPayload("o3", { shadow: true }))
    );
    // Invalid empty items list fails
    await assertFails(
      setDoc(doc(aliceDb, "orders/o4"), validOrderPayload("o4", { items: [] }))
    );

    // Owner list query scoped by userId works; cross-user unscoped list fails
    await assertSucceeds(getDocs(query(collection(aliceDb, "orders"), where("userId", "==", "alice"))));
    await assertFails(getDocs(collection(bobDb, "orders")));

    // Non-admin cannot change order total; owner can cancel own `new` order
    await assertFails(updateDoc(doc(aliceDb, "orders/o1"), { total: 1 }));
    await assertSucceeds(updateDoc(doc(aliceDb, "orders/o1"), { status: "cancelled" }));
    await assertFails(deleteDoc(doc(aliceDb, "orders/o1")));

    // Admin can read, list, update, and delete orders
    await assertSucceeds(getDoc(doc(adminDb, "orders/o1")));
    await assertSucceeds(getDocs(collection(adminDb, "orders")));
    await assertSucceeds(updateDoc(doc(adminDb, "orders/o1"), { total: 1200 }));
    await assertSucceeds(deleteDoc(doc(adminDb, "orders/o1")));
  });

  it("enforces RBAC on /users, /admins, and /inventory", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "admins/role-admin"), {
        username: "manager",
        email: "manager@example.com",
        role: "product_manager",
        permissions: ["manage_products"],
      });
      await setDoc(doc(ctx.firestore(), "users/staff-1"), {
        uid: "staff-1",
        username: "staff",
        email: "staff@example.com",
        role: "order_manager",
        permissions: ["manage_orders"],
        isActive: true,
      });
      await setDoc(doc(ctx.firestore(), "inventory/inv-1"), {
        id: "inv-1",
        productId: "p1",
        sku: "SKU-1",
        productName: "Cable",
        stock: 15,
      });
    });

    const guestDb = guestContext().firestore();
    const userDb = userContext("cust-1", "cust@example.com").firestore();
    const roleAdminDb = userContext("role-admin", "manager@example.com").firestore();
    const staffDb = userContext("staff-1", "staff@example.com").firestore();
    const adminDb = adminContext().firestore();

    // Users collection: self-signup as customer only
    await assertSucceeds(
      setDoc(doc(userDb, "users/cust-1"), {
        uid: "cust-1",
        username: "cust",
        email: "cust@example.com",
        role: "customer",
        permissions: [],
      })
    );
    await assertFails(
      setDoc(doc(userDb, "users/cust-2"), {
        uid: "cust-2",
        username: "hacker",
        email: "hacker@example.com",
        role: "super_admin",
        permissions: ["all"],
      })
    );
    await assertSucceeds(
      updateDoc(doc(userDb, "users/cust-1"), { name: "Updated", updatedAt: "2026-12-25T00:00:00Z" })
    );
    await assertFails(updateDoc(doc(userDb, "users/cust-1"), { role: "super_admin" }));
    await assertSucceeds(getDoc(doc(userDb, "users/cust-1")));
    await assertFails(getDocs(collection(userDb, "users")));
    await assertSucceeds(getDocs(collection(adminDb, "users")));

    // Admins doc grants product writes; staff doc role grants order reads
    await assertSucceeds(setDoc(doc(roleAdminDb, "products/p3"), validProductPayload("p3")));
    await assertSucceeds(getDocs(collection(staffDb, "orders")));
    await assertSucceeds(getDoc(doc(roleAdminDb, "admins/role-admin")));
    await assertFails(getDoc(doc(userDb, "admins/role-admin")));
    await assertFails(
      setDoc(doc(adminDb, "admins/bad-role"), {
        username: "bad",
        email: "bad@example.com",
        role: "invalid_role",
        permissions: [],
      })
    );
    await assertSucceeds(
      setDoc(doc(adminDb, "admins/new-admin"), {
        username: "ops",
        email: "ops@example.com",
        role: "inventory_manager",
        permissions: ["manage_inventory"],
      })
    );
    await assertSucceeds(deleteDoc(doc(adminDb, "admins/new-admin")));

    // Inventory: signed-in read/list with stock >= 0; guest blocked; admin writes
    await assertSucceeds(getDoc(doc(userDb, "inventory/inv-1")));
    await assertSucceeds(getDocs(query(collection(userDb, "inventory"), where("stock", ">=", 0))));
    await assertFails(getDoc(doc(guestDb, "inventory/inv-1")));
    await assertFails(updateDoc(doc(userDb, "inventory/inv-1"), { stock: 0 }));
    await assertSucceeds(updateDoc(doc(adminDb, "inventory/inv-1"), { stock: 20 }));
    await assertSucceeds(deleteDoc(doc(adminDb, "inventory/inv-1")));
  });

  it("secures analytics, newsletter, notifications, alerts, FAQs, social, wishlists, and audit logs", async () => {
    const guestDb = guestContext().firestore();
    const userDb = userContext().firestore();
    const unverifiedDb = unverifiedAdminEmailContext().firestore();
    const adminDb = adminContext().firestore();

    // search_analytics
    await assertSucceeds(
      setDoc(doc(guestDb, "search_analytics/evt-1"), {
        id: "evt-1",
        term: "iPhone 16",
        normalizedTerm: "iphone 16",
        timestamp: "2026-12-25T10:00:00Z",
        source: "navbar",
        intentPattern: "brand_model",
      })
    );
    await assertFails(getDoc(doc(guestDb, "search_analytics/evt-1")));
    await assertSucceeds(getDoc(doc(adminDb, "search_analytics/evt-1")));
    await assertSucceeds(deleteDoc(doc(adminDb, "search_analytics/evt-1")));

    // newsletter_subscribers
    await assertSucceeds(
      setDoc(doc(guestDb, "newsletter_subscribers/sub-1"), {
        id: "sub-1",
        email: "news@example.com",
        subscribedAt: "2026-12-25T10:00:00Z",
        lang: "en",
        source: "footer",
      })
    );
    await assertFails(
      setDoc(doc(guestDb, "newsletter_subscribers/sub-bad"), {
        id: "sub-bad",
        email: "bad@example.com",
        subscribedAt: "2026-12-25T10:00:00Z",
        lang: "fr",
        source: "footer",
      })
    );
    await assertSucceeds(updateDoc(doc(guestDb, "newsletter_subscribers/sub-1"), { lang: "ar" }));
    await assertFails(updateDoc(doc(guestDb, "newsletter_subscribers/sub-1"), { email: "spoof@example.com" }));
    await assertFails(getDoc(doc(guestDb, "newsletter_subscribers/sub-1")));
    await assertSucceeds(getDocs(collection(adminDb, "newsletter_subscribers")));
    await assertSucceeds(deleteDoc(doc(adminDb, "newsletter_subscribers/sub-1")));

    // social_posts & social_accounts
    await assertFails(setDoc(doc(userDb, "social_posts/sp-1"), { title: "nope" }));
    await assertSucceeds(setDoc(doc(adminDb, "social_posts/sp-1"), { title: "ok" }));
    await assertSucceeds(getDoc(doc(adminDb, "social_posts/sp-1")));
    await assertSucceeds(deleteDoc(doc(adminDb, "social_posts/sp-1")));

    await assertFails(getDoc(doc(userDb, "social_accounts/sa-1")));
    await assertSucceeds(setDoc(doc(adminDb, "social_accounts/sa-1"), { handle: "@onalaa" }));
    await assertSucceeds(deleteDoc(doc(adminDb, "social_accounts/sa-1")));

    // stock_notifications
    await assertSucceeds(
      setDoc(doc(guestDb, "stock_notifications/sn-1"), {
        id: "sn-1",
        productId: "p1",
        productName: "iPhone 16",
        productPrice: 999,
        email: "wait@example.com",
        lang: "en",
        status: "pending",
        createdAt: "2026-12-25T10:00:00Z",
      })
    );
    await assertFails(
      setDoc(doc(guestDb, "stock_notifications/sn-bad"), {
        id: "sn-bad",
        productId: "p1",
        productName: "iPhone 16",
        productPrice: 999,
        email: "wait@example.com",
        lang: "en",
        status: "notified",
        createdAt: "2026-12-25T10:00:00Z",
      })
    );
    await assertSucceeds(updateDoc(doc(guestDb, "stock_notifications/sn-1"), { lang: "ar" }));
    await assertFails(
      updateDoc(doc(guestDb, "stock_notifications/sn-1"), {
        status: "notified",
        notifiedAt: "2026-12-25T12:00:00Z",
      })
    );
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "stock_notifications/sn-notified"), {
        id: "sn-notified",
        productId: "p1",
        productName: "iPhone 16",
        productPrice: 999,
        email: "done@example.com",
        lang: "en",
        status: "notified",
        createdAt: "2026-12-25T10:00:00Z",
        notifiedAt: "2026-12-25T11:00:00Z",
      });
    });
    await assertFails(
      updateDoc(doc(guestDb, "stock_notifications/sn-notified"), {
        lang: "ar",
        status: "pending",
      })
    );
    await assertFails(getDoc(doc(guestDb, "stock_notifications/sn-1")));
    await assertSucceeds(deleteDoc(doc(adminDb, "stock_notifications/sn-1")));
    await assertSucceeds(deleteDoc(doc(adminDb, "stock_notifications/sn-notified")));

    // product_faqs
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "product_faqs/faq-pub"), { isPublished: true, q: "Warranty?" });
      await setDoc(doc(ctx.firestore(), "product_faqs/faq-priv"), { isPublished: false, q: "Draft" });
    });
    await assertSucceeds(getDoc(doc(guestDb, "product_faqs/faq-pub")));
    await assertSucceeds(getDocs(query(collection(guestDb, "product_faqs"), where("isPublished", "==", true))));
    await assertFails(getDoc(doc(guestDb, "product_faqs/faq-priv")));
    await assertSucceeds(getDoc(doc(adminDb, "product_faqs/faq-priv")));
    await assertFails(setDoc(doc(userDb, "product_faqs/faq-bad"), { isPublished: true }));
    await assertSucceeds(setDoc(doc(adminDb, "product_faqs/faq-ok"), { isPublished: true }));

    // price_drop_alerts
    await assertSucceeds(
      setDoc(doc(guestDb, "price_drop_alerts/pd-1"), {
        id: "pd-1",
        productId: "p1",
        productName: "iPhone 16",
        subscribedPrice: 999,
        email: "deal@example.com",
        lang: "en",
        status: "pending",
        source: "pdp",
        createdAt: "2026-12-25T10:00:00Z",
      })
    );
    await assertFails(
      setDoc(doc(guestDb, "price_drop_alerts/pd-bad"), {
        id: "pd-bad",
        productId: "p1",
        productName: "iPhone 16",
        subscribedPrice: 999,
        email: "deal@example.com",
        lang: "en",
        status: "pending",
        source: "pdp",
        createdAt: "2026-12-25T10:00:00Z",
        notifiedAt: "2026-12-25T10:00:00Z",
      })
    );
    await assertSucceeds(updateDoc(doc(guestDb, "price_drop_alerts/pd-1"), { subscribedPrice: 950 }));
    await assertFails(getDoc(doc(guestDb, "price_drop_alerts/pd-1")));
    await assertSucceeds(deleteDoc(doc(adminDb, "price_drop_alerts/pd-1")));

    // whatsapp_price_alerts
    await assertSucceeds(
      setDoc(doc(guestDb, "whatsapp_price_alerts/wa-1"), {
        id: "wa-1",
        productId: "p1",
        productName: "iPhone 16",
        subscribedPrice: 999,
        targetPrice: 900,
        whatsappPhone: "+961 70 123 456",
        channel: "whatsapp",
        lang: "en",
        status: "pending",
        source: "pdp",
        createdAt: "2026-12-25T10:00:00Z",
      })
    );
    await assertFails(
      setDoc(doc(guestDb, "whatsapp_price_alerts/wa-bad"), {
        id: "wa-bad",
        productId: "p1",
        productName: "iPhone 16",
        subscribedPrice: 999,
        whatsappPhone: "12",
        channel: "sms",
        lang: "en",
        status: "pending",
        source: "pdp",
        createdAt: "2026-12-25T10:00:00Z",
      })
    );
    await assertSucceeds(updateDoc(doc(guestDb, "whatsapp_price_alerts/wa-1"), { targetPrice: 850 }));
    await assertFails(getDoc(doc(guestDb, "whatsapp_price_alerts/wa-1")));
    await assertSucceeds(deleteDoc(doc(adminDb, "whatsapp_price_alerts/wa-1")));

    // shared_wishlists
    await assertSucceeds(
      setDoc(doc(guestDb, "shared_wishlists/share-123456"), {
        id: "share-123456",
        productIds: ["p1", "p2"],
        itemCount: 2,
        lang: "en",
        createdAt: "2026-12-25T10:00:00Z",
      })
    );
    await assertFails(
      setDoc(doc(guestDb, "shared_wishlists/share-bad123"), {
        id: "share-bad123",
        productIds: ["p1"],
        itemCount: 99,
        lang: "en",
        createdAt: "2026-12-25T10:00:00Z",
      })
    );
    await assertSucceeds(getDoc(doc(guestDb, "shared_wishlists/share-123456")));
    await assertFails(getDoc(doc(guestDb, "shared_wishlists/short")));
    await assertFails(getDocs(collection(guestDb, "shared_wishlists")));
    await assertSucceeds(getDocs(collection(adminDb, "shared_wishlists")));

    // admin_activity_logs (append-only for admins)
    await assertFails(setDoc(doc(userDb, "admin_activity_logs/l1"), { action: "nope" }));
    await assertSucceeds(setDoc(doc(adminDb, "admin_activity_logs/l1"), { action: "ok" }));
    await assertSucceeds(getDoc(doc(adminDb, "admin_activity_logs/l1")));
    await assertFails(updateDoc(doc(adminDb, "admin_activity_logs/l1"), { action: "edit" }));
    await assertFails(deleteDoc(doc(adminDb, "admin_activity_logs/l1")));

    // adminAuditLogs (server-only writes, admin-only reads)
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "adminAuditLogs/log-1"), {
        action: "GRANT_ADMIN",
        targetUid: "user-1",
        actor: "cli-script",
      });
    });
    await assertSucceeds(getDoc(doc(adminDb, "adminAuditLogs/log-1")));
    await assertSucceeds(getDocs(collection(adminDb, "adminAuditLogs")));
    await assertFails(getDoc(doc(guestDb, "adminAuditLogs/log-1")));
    await assertFails(getDoc(doc(userDb, "adminAuditLogs/log-1")));
    await assertFails(getDoc(doc(unverifiedDb, "adminAuditLogs/log-1")));
    await assertFails(setDoc(doc(adminDb, "adminAuditLogs/log-2"), { action: "REVOKE_ADMIN" }));
    await assertFails(updateDoc(doc(adminDb, "adminAuditLogs/log-1"), { reason: "tampered" }));
    await assertFails(deleteDoc(doc(adminDb, "adminAuditLogs/log-1")));

    // Default-deny catch-all blocks unlisted paths even for admins
    await assertFails(getDoc(doc(userDb, "secretAudit/a1")));
    await assertFails(setDoc(doc(adminDb, "secretAudit/a1"), { v: 1 }));
    await assertFails(setDoc(doc(adminDb, "adminSettings/global"), { v: 1 }));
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
    await assertFails(listAll(ref(guestStorage, "products/p1")));
    await assertSucceeds(listAll(ref(adminStorage, "products/p1")));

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

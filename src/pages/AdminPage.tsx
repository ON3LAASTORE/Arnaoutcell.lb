import React, { useEffect, useState } from 'react';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
import { useAdmin } from '../context/AdminContext';
import { useShop } from '../context/ShopContext';
import { AdminGuard } from '../components/admin/AdminGuard';
import { AdminLayout } from '../components/admin/AdminLayout';
import { AdminOverview } from '../components/admin/AdminOverview';
import { ChunkErrorBoundary } from '../components/ChunkErrorBoundary';
import { safeLazy } from '../utils/lazyImportHelpers';
import {
  buildAdminPathForTab,
  clearPendingAdminRedirect,
  extractAdminRedirectTarget,
  readPendingAdminRedirect,
  resolveAdminTabFromPath,
  savePendingAdminRedirect,
} from '../utils/firebaseAuthHelpers';
import { firebaseApp } from '../firebase';
import { getProducts, saveCategories, saveProducts } from '../services/storageService';
import { flushPendingStorageCleanupQueue } from '../services/productMediaService';
import {
  seedInitialProductsToCloud,
  subscribeToLiveProducts,
} from '../services/productFirestoreService';
import {
  seedInitialCategoriesToCloud,
  subscribeToLiveCategories,
} from '../services/categoryFirestoreService';

// Code-split admin modules to prevent downloading entire admin suite on initial open
const AdminStatistics = safeLazy(() => import('../components/admin/AdminStatistics'), 'AdminStatistics');
const AdminProducts = safeLazy(() => import('../components/admin/AdminProducts'), 'AdminProducts');
const AdminSocialMarketing = safeLazy(
  () => import('../components/admin/AdminSocialMarketing'),
  'AdminSocialMarketing'
);
const AdminOffers = safeLazy(() => import('../components/admin/AdminOffers'), 'AdminOffers');
const AdminOrders = safeLazy(() => import('../components/admin/AdminOrders'), 'AdminOrders');
const AdminInventory = safeLazy(() => import('../components/admin/AdminInventory'), 'AdminInventory');
const AdminCategoriesBrands = safeLazy(
  () => import('../components/admin/AdminCategoriesBrands'),
  'AdminCategoriesBrands'
);
const AdminContent = safeLazy(() => import('../components/admin/AdminContent'), 'AdminContent');
const AdminCustomers = safeLazy(() => import('../components/admin/AdminCustomers'), 'AdminCustomers');
const AdminActivityLog = safeLazy(() => import('../components/admin/AdminActivityLog'), 'AdminActivityLog');
const AdminSettings = safeLazy(() => import('../components/admin/AdminSettings'), 'AdminSettings');

const auth = getAuth(firebaseApp);

const AdminTabSpinner: React.FC = () => (
  <div className="flex items-center justify-center min-h-[40vh] w-full">
    <div className="w-8 h-8 rounded-full border-3 border-[#007AFF] border-t-transparent animate-spin" />
  </div>
);

function resolveInitialAdminTab(): string {
  if (typeof window === 'undefined') return 'overview';
  const searchParams = new URLSearchParams(window.location.search);
  const redirectTarget = extractAdminRedirectTarget(searchParams.get('redirect'));
  return (
    resolveAdminTabFromPath(redirectTarget) ||
    resolveAdminTabFromPath(window.location.pathname) ||
    'overview'
  );
}

export const AdminPage: React.FC = () => {
  const {
    isAuthenticated,
    hasRole,
    hasPermission,
    reportPermissionDenied,
  } = useAdmin();
  const { refreshData } = useShop();
  const [activeTab, setActiveTab] = useState<string>(resolveInitialAdminTab);
  const [targetProductId, setTargetProductId] = useState<string | undefined>(undefined);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUserActive, setFirebaseUserActive] = useState<boolean>(() => Boolean(auth.currentUser));

  // Capture intended `/admin` deep-link target (from Gmail, bookmarks, or ?redirect=/admin...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const searchParams = new URLSearchParams(window.location.search);
    const explicitRedirect = extractAdminRedirectTarget(searchParams.get('redirect'));
    const pathTarget = extractAdminRedirectTarget(window.location.pathname);
    if (explicitRedirect && explicitRedirect !== '/admin/login') {
      savePendingAdminRedirect(explicitRedirect);
    } else if (pathTarget && pathTarget !== '/admin/login') {
      savePendingAdminRedirect(pathTarget);
    }
  }, []);

  // Route guard using Firebase Auth state listener: waits for hydration before gating route
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUserActive(Boolean(fbUser));
      setAuthReady(true);
      if (!fbUser) {
        setTargetProductId(undefined);
      }
    });
    return () => unsubscribe();
  }, []);

  const fullyAuthenticated = isAuthenticated && firebaseUserActive;

  // Restore saved deep-link target once Firebase Auth verifies an authorized admin
  useEffect(() => {
    if (!fullyAuthenticated || typeof window === 'undefined') return;
    const pendingTarget = readPendingAdminRedirect();
    const searchParams = new URLSearchParams(window.location.search);
    const queryTarget = extractAdminRedirectTarget(searchParams.get('redirect'));
    const currentPath = window.location.pathname.toLowerCase();

    const targetPath =
      queryTarget && queryTarget !== '/admin/login'
        ? queryTarget
        : pendingTarget && pendingTarget !== '/admin/login'
        ? pendingTarget
        : currentPath === '/admin' || currentPath === '/admin/login'
        ? '/admin/dashboard'
        : null;

    if (targetPath) {
      const targetTab = resolveAdminTabFromPath(targetPath);
      if (targetTab) {
        setActiveTab(targetTab);
      }
      const normalizedUrl = targetPath === '/admin' ? '/admin/dashboard' : targetPath;
      if (`${window.location.pathname}${window.location.search}` !== normalizedUrl) {
        try {
          window.history.replaceState({ view: 'admin' }, '', normalizedUrl);
        } catch {
          // ignore history errors
        }
      }
      clearPendingAdminRedirect();
    }
  }, [fullyAuthenticated]);

  const canSeedProducts =
    fullyAuthenticated &&
    hasRole(['super_admin']) &&
    hasPermission('full_stock');
  const canSeedCategories =
    fullyAuthenticated &&
    (hasRole(['super_admin', 'product_manager']) ||
      hasPermission(['full_stock', 'manage_categories']));

  // Isolated Admin real-time sync: only runs while Admin Dashboard is mounted & authenticated,
  // preserving storefront read quota and cleanly unsubscribing on unmount.
  useEffect(() => {
    if (!fullyAuthenticated) return;
    let hasFlushedPendingCleanups = false;

    const unsubscribeProducts = subscribeToLiveProducts(
      (liveProducts) => {
        if (liveProducts && liveProducts.length > 0) {
          saveProducts(liveProducts);
          refreshData();
          if (!hasFlushedPendingCleanups) {
            hasFlushedPendingCleanups = true;
            void flushPendingStorageCleanupQueue(liveProducts);
          }
        }
      },
      () => {
        if (!hasFlushedPendingCleanups) {
          hasFlushedPendingCleanups = true;
          void flushPendingStorageCleanupQueue(getProducts());
        }
        if (canSeedProducts) {
          seedInitialProductsToCloud().catch(console.error);
        }
      }
    );

    const unsubscribeCategories = subscribeToLiveCategories(
      (liveCategories) => {
        if (liveCategories && liveCategories.length > 0) {
          saveCategories(liveCategories);
          refreshData();
        }
      },
      () => {
        if (canSeedCategories) {
          seedInitialCategoriesToCloud().catch(console.error);
        }
      }
    );

    return () => {
      unsubscribeProducts();
      unsubscribeCategories();
    };
  }, [fullyAuthenticated, canSeedProducts, canSeedCategories, refreshData]);

  const handleShareProduct = (productId: string) => {
    setTargetProductId(productId);
    setActiveTab('social_marketing');
    if (typeof window !== 'undefined') {
      try {
        window.history.replaceState({ view: 'admin' }, '', buildAdminPathForTab('social_marketing'));
      } catch {
        // ignore history errors
      }
    }
  };

  const canAccessTab = (tab: string): boolean => {
    switch (tab) {
      case 'overview':
        return true;
      case 'statistics':
        return hasRole(['super_admin', 'product_manager', 'order_manager']) || hasPermission('view_analytics');
      case 'products':
      case 'offers':
        return hasRole(['super_admin', 'product_manager']) || hasPermission(['full_stock', 'manage_products']);
      case 'categories':
        return hasRole(['super_admin', 'product_manager']) || hasPermission(['full_stock', 'manage_categories']);
      case 'social_marketing':
      case 'content':
        return hasRole(['super_admin', 'product_manager']) || hasPermission('manage_content');
      case 'orders':
        return hasRole(['super_admin', 'order_manager']) || hasPermission('manage_orders');
      case 'customers':
        return hasRole(['super_admin', 'order_manager']) || hasPermission('manage_customers');
      case 'inventory':
        return hasRole(['super_admin', 'inventory_manager']) || hasPermission(['full_stock', 'manage_inventory']);
      case 'activity_log':
        return hasRole(['super_admin']) || hasPermission('view_audit_logs');
      case 'settings':
        return hasRole(['super_admin']) || hasPermission('manage_settings');
      default:
        return false;
    }
  };

  const handleSelectTab = (tab: string) => {
    if (!canAccessTab(tab)) {
      reportPermissionDenied({
        requiredPermissions:
          tab === 'inventory'
            ? ['full_stock', 'manage_inventory']
            : tab === 'settings'
            ? ['manage_settings']
            : tab === 'activity_log'
            ? ['view_audit_logs']
            : ['full_admin'],
        actionEn: `Open restricted section (${tab})`,
        actionAr: `فتح قسم مقيد (${tab})`,
      });
      return;
    }
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      try {
        window.history.replaceState({ view: 'admin' }, '', buildAdminPathForTab(tab));
      } catch {
        // ignore history errors
      }
    }
  };

  const resolvedTab = canAccessTab(activeTab) ? activeTab : 'overview';

  return (
    <AdminGuard firebaseReady={authReady} firebaseUserActive={firebaseUserActive}>
      <AdminLayout activeTab={resolvedTab} setActiveTab={handleSelectTab}>
        <ChunkErrorBoundary resetKey={resolvedTab} label={`admin-${resolvedTab}`}>
          <React.Suspense fallback={<AdminTabSpinner />}>
            {resolvedTab === 'overview' && <AdminOverview />}
            {resolvedTab === 'statistics' && <AdminStatistics />}
            {resolvedTab === 'products' && <AdminProducts onShareProduct={handleShareProduct} />}
            {resolvedTab === 'social_marketing' && (
              <AdminSocialMarketing initialProductId={targetProductId} />
            )}
            {resolvedTab === 'offers' && <AdminOffers onShareProduct={handleShareProduct} />}
            {resolvedTab === 'orders' && <AdminOrders />}
            {resolvedTab === 'inventory' && <AdminInventory />}
            {resolvedTab === 'categories' && <AdminCategoriesBrands />}
            {resolvedTab === 'content' && <AdminContent />}
            {resolvedTab === 'customers' && <AdminCustomers />}
            {resolvedTab === 'activity_log' && <AdminActivityLog />}
            {resolvedTab === 'settings' && <AdminSettings onNavigateTab={handleSelectTab} />}
          </React.Suspense>
        </ChunkErrorBoundary>
      </AdminLayout>
    </AdminGuard>
  );
};

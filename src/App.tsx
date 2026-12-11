import React, { useCallback, useEffect, useState } from 'react';
import { ShoppingBag, ArrowLeft } from 'lucide-react';
import { User } from 'firebase/auth';
import { CartItem, GalleryPhoto, Product, Review, SiteSettings } from './types.ts';
import { subscribeAuthState } from './lib/firebase.ts';
import { StorefrontView } from './components/StorefrontView.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { OfflineIndicator } from './components/PWAInstallButton.tsx';
import { fetchJson } from './lib/http.ts';

const DEFAULT_SETTINGS: SiteSettings = {
  id: 1,
  farmName: 'Kebun ManggungJaya',
  tagline: 'Hasil Panen Pisang, Sayuran & Kelapa Segar dari Desa ManggungJaya, Cilamaya Kulon',
  primaryColor: '#1E3F20',
  accentColor: '#D97706',
  whatsappNumber: '6281234567890',
  adminEmail: 'asepsulistiyono1@gmail.com',
  addressText: 'Desa ManggungJaya, Kec. Cilamaya Kulon, Kab. Karawang, Jawa Barat 41384',
  spreadsheetId: '',
  sheetTabName: 'GaleriPanen',
  monthlyPdfAutoExport: true,
  lastMonthlyExport: '',
  paymentGatewayProvider: 'Midtrans / Xendit QRIS & VA',
};

const STOREFRONT_CACHE_KEY = 'kmj_storefront_cache_v1';

export default function App() {
  const [viewMode, setViewMode] = useState<'storefront' | 'admin'>('storefront');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SETTINGS);
  const [products, setProducts] = useState<Product[]>([]);
  const [gallery, setGallery] = useState<GalleryPhoto[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loadingStore, setLoadingStore] = useState(true);
  const [storeError, setStoreError] = useState<string | null>(null);

  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);

  const loadStorefront = useCallback(async () => {
    try {
      setStoreError(null);
      const data = await fetchJson<{
        settings?: SiteSettings;
        products?: Product[];
        gallery?: GalleryPhoto[];
        reviews?: Review[];
      }>('/api/storefront', { retries: 4, retryDelayMs: 1500 });
      if (data.settings) setSettings(data.settings);
      setProducts(data.products || []);
      setGallery(data.gallery || []);
      setReviews(data.reviews || []);
      try {
        localStorage.setItem(STOREFRONT_CACHE_KEY, JSON.stringify(data));
      } catch {
        // ignore quota errors
      }
    } catch (err: any) {
      let restoredFromCache = false;
      try {
        const cachedRaw = localStorage.getItem(STOREFRONT_CACHE_KEY);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached.settings) setSettings(cached.settings);
          if (Array.isArray(cached.products)) setProducts(cached.products);
          if (Array.isArray(cached.gallery)) setGallery(cached.gallery);
          if (Array.isArray(cached.reviews)) setReviews(cached.reviews);
          restoredFromCache = true;
        }
      } catch {
        // ignore corrupted cache
      }
      if (!restoredFromCache) {
        setStoreError(err.message || 'Gagal terhubung ke server kebun.');
      }
    } finally {
      setLoadingStore(false);
    }
  }, []);

  useEffect(() => {
    void loadStorefront();
  }, [loadStorefront]);

  // Automatic background recovery polling if backend was waking up on initial load
  useEffect(() => {
    if (!storeError) return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (attempts > 12) {
        window.clearInterval(timer);
        return;
      }
      void loadStorefront();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [storeError, loadStorefront]);

  // Real-time SSE sync for storefront inventory & settings
  useEffect(() => {
    const es = new EventSource('/api/events');
    const handleSync = () => {
      void loadStorefront();
    };
    es.addEventListener('connected', () => {
      // Auto-recover if initial fetch occurred while server was waking up
      setStoreError((prev) => {
        if (prev) void loadStorefront();
        return prev;
      });
    });
    es.addEventListener('inventory_updated', handleSync);
    es.addEventListener('settings_updated', handleSync);
    return () => {
      es.close();
    };
  }, [loadStorefront]);

  // Firebase Auth subscription
  useEffect(() => {
    const unsub = subscribeAuthState((user) => {
      setFirebaseUser(user);
    });
    return () => unsub();
  }, []);

  // Google Maps Platform Quota Exceeded listener
  useEffect(() => {
    const handleQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  // Sync dynamic brand CSS variables
  useEffect(() => {
    document.documentElement.style.setProperty('--brand-primary', settings.primaryColor || '#1E3F20');
    document.documentElement.style.setProperty('--brand-accent', settings.accentColor || '#D97706');
  }, [settings.primaryColor, settings.accentColor]);

  const handleAddToCart = (product: Product) => {
    setCartItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        const nextQty = Math.min(product.stock, existing.quantity + 1);
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, product, quantity: nextQty } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    setCartOpen(true);
  };

  const handleUpdateCartQty = (productId: number, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((i) => {
          if (i.product.id !== productId) return i;
          const nextQty = Math.min(i.product.stock, i.quantity + delta);
          return nextQty <= 0 ? null : { ...i, quantity: nextQty };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const handleRemoveCartItem = (productId: number) => {
    setCartItems((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const totalCartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);

  const scrollToSection = (id: string) => {
    if (viewMode !== 'storefront') {
      setViewMode('storefront');
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF9] text-stone-900">
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-stone-200">
        <div className="max-w-6xl mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setViewMode('storefront')}
            className="font-display text-lg font-bold tracking-tight text-stone-900 whitespace-nowrap shrink-0"
          >
            {settings.farmName}
          </button>

          {/* Zone 2: 5 concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
            <button
              type="button"
              onClick={() => scrollToSection('katalog')}
              className="hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Katalog
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('galeri')}
              className="hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Galeri
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('lokasi')}
              className="hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Lokasi
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('ulasan')}
              className="hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Ulasan
            </button>
            <button
              type="button"
              onClick={() => setViewMode('admin')}
              className={`hover:text-stone-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'admin' ? 'text-stone-900 font-semibold underline' : ''
              }`}
            >
              Admin
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            {viewMode === 'admin' ? (
              <button
                type="button"
                onClick={() => setViewMode('storefront')}
                className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Kembali ke Toko
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                style={{ backgroundColor: settings.primaryColor || '#1E3F20' }}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span className="tabular-nums">Keranjang ({totalCartCount})</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      {storeError && viewMode === 'storefront' && (
        <div className="max-w-6xl mx-auto px-6 pt-6 w-full">
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-center justify-between">
            <span>{storeError}</span>
            <button
              type="button"
              onClick={() => loadStorefront()}
              className="font-semibold underline"
            >
              Coba Lagi
            </button>
          </div>
        </div>
      )}

      {viewMode === 'admin' ? (
        <AdminDashboard
          firebaseUser={firebaseUser}
          onSettingsUpdated={(updated) => setSettings(updated)}
          onStorefrontDataChanged={() => void loadStorefront()}
        />
      ) : loadingStore ? (
        <div className="max-w-6xl mx-auto px-6 py-20 w-full space-y-6">
          <div className="h-72 rounded-2xl bg-stone-200 animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="h-64 rounded-xl bg-stone-200 animate-pulse" />
            <div className="h-64 rounded-xl bg-stone-200 animate-pulse" />
            <div className="h-64 rounded-xl bg-stone-200 animate-pulse" />
          </div>
        </div>
      ) : (
        <StorefrontView
          settings={settings}
          products={products}
          gallery={gallery}
          reviews={reviews}
          onAddToCart={handleAddToCart}
          onRefreshStorefront={() => void loadStorefront()}
          onOpenAdmin={() => setViewMode('admin')}
        />
      )}

      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cartItems}
        settings={settings}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={() => setCartItems([])}
        onOrderSuccess={() => void loadStorefront()}
      />

      <OfflineIndicator />
    </div>
  );
}

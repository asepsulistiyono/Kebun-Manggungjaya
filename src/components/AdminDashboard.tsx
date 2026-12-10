import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  LogOut,
  Mail,
  MessageCircle,
  Package,
  Palette,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  Users,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  AuditLogRecord,
  GalleryPhoto,
  NotificationRecord,
  OrderRecord,
  Product,
  SiteSettings,
  UserRecord,
} from '../types.ts';
import {
  getFreshIdToken,
  getWorkspaceAccessToken,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase.ts';
import {
  appendGalleryRowToSheet,
  createFarmGallerySheet,
  readGalleryFromSheet,
  sendOrderEmailViaGmail,
  SheetGalleryRow,
} from '../lib/workspaceApi.ts';
import { exportSalesReportExcel, exportSalesReportPdf, formatRupiah } from '../lib/reports.ts';
import { fetchJson } from '../lib/http.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface AdminDashboardProps {
  firebaseUser: User | null;
  onSettingsUpdated: (settings: SiteSettings) => void;
  onStorefrontDataChanged: () => void;
}

type AdminTab =
  | 'analytics'
  | 'orders'
  | 'inventory'
  | 'gallery'
  | 'reports'
  | 'appearance'
  | 'users';

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  firebaseUser,
  onSettingsUpdated,
  onStorefrontDataChanged,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [currentUserRole, setCurrentUserRole] = useState<string | null>(null);

  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [gallery, setGallery] = useState<GalleryPhoto[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [usersList, setUsersList] = useState<UserRecord[]>([]);

  // Push Notification state
  const [pushPermission, setPushPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );

  // Confirm Dialog for Workspace mutations (Sheets/Gmail)
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Product Form State
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [prodSku, setProdSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodCategory, setProdCategory] = useState('Pisang');
  const [prodVariety, setProdVariety] = useState('');
  const [prodUnit, setProdUnit] = useState('sisir');
  const [prodPrice, setProdPrice] = useState('24000');
  const [prodStock, setProdStock] = useState('25');
  const [prodMinAlert, setProdMinAlert] = useState('10');
  const [prodSchedule, setProdSchedule] = useState('Panen Pagi · 06:00 WIB');
  const [prodImage, setProdImage] = useState('/src/assets/images/product_pisang_manggungjaya_1796636749397.jpg');
  const [prodDesc, setProdDesc] = useState('');

  // Batch Inventory Sync JSON / quick SKU adjust
  const [syncSku, setSyncSku] = useState('KMJ-PSG-01');
  const [syncStockVal, setSyncStockVal] = useState('50');

  // Gallery / Google Sheets state
  const [sheetIdInput, setSheetIdInput] = useState('');
  const [sheetTabInput, setSheetTabInput] = useState('GaleriPanen');
  const [photoTitle, setPhotoTitle] = useState('');
  const [photoCategory, setPhotoCategory] = useState('Panen Harian');
  const [photoUrl, setPhotoUrl] = useState('/src/assets/images/gallery_panen_pagi_1796636749499.jpg');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoDate, setPhotoDate] = useState(new Date().toISOString().slice(0, 10));

  // Report filter
  const [reportMonth, setReportMonth] = useState(new Date().toISOString().slice(0, 7));

  // Appearance form
  const [formSettings, setFormSettings] = useState<Partial<SiteSettings>>({});

  const fetchOverview = useCallback(async () => {
    const idToken = await getFreshIdToken();
    if (!idToken) return;
    setLoading(true);
    setAuthError(null);
    try {
      const meData = await fetchJson<{ user: { role: string; email: string } }>('/api/me', {
        headers: { Authorization: `Bearer ${idToken}` },
        retries: 2,
        retryDelayMs: 1200,
      });
      setCurrentUserRole(meData.user.role);

      if (meData.user.role !== 'owner' && meData.user.role !== 'staff') {
        setAuthError(
          `Akun ${meData.user.email} terdaftar sebagai Pelanggan. Hubungi Pemilik Kebun untuk akses Staf/Admin.`
        );
        return;
      }

      const data = await fetchJson<any>('/api/admin/overview', {
        headers: { Authorization: `Bearer ${idToken}` },
        retries: 2,
        retryDelayMs: 1200,
      });

      setSettings(data.settings);
      setFormSettings(data.settings);
      setSheetIdInput(data.settings?.spreadsheetId || '');
      setSheetTabInput(data.settings?.sheetTabName || 'GaleriPanen');
      setProducts(data.products || []);
      setOrders(data.orders || []);
      setGallery(data.gallery || []);
      setNotifications(data.notifications || []);
      setAuditLogs(data.auditLogs || []);
      setUsersList(data.users || []);
    } catch (err: any) {
      setAuthError(err.message || 'Gagal memuat dashboard admin.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (firebaseUser) {
      void fetchOverview();
    } else {
      setCurrentUserRole(null);
    }
  }, [firebaseUser, fetchOverview]);

  // Real-time SSE listener for incoming orders & push notifications
  useEffect(() => {
    if (!firebaseUser || (currentUserRole !== 'owner' && currentUserRole !== 'staff')) return;
    const es = new EventSource('/api/events');

    const handleOrderNew = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data);
        const payload = parsed.payload || {};
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(`Pesanan Baru ${payload.orderCode || ''}`, {
            body: `${payload.customerName || 'Pelanggan'} · ${formatRupiah(Number(payload.totalAmount || 0))}`,
            icon: '/pwa-192x192.png',
          });
        }
        setBannerMsg(`Pesanan baru masuk: ${payload.orderCode} (${payload.customerName})`);
        void fetchOverview();
      } catch {
        // ignore parse issues
      }
    };

    const handleRefresh = () => {
      void fetchOverview();
    };

    es.addEventListener('order_new', handleOrderNew);
    es.addEventListener('order_updated', handleRefresh);
    es.addEventListener('inventory_updated', handleRefresh);

    return () => {
      es.close();
    };
  }, [firebaseUser, currentUserRole, fetchOverview]);

  // Automatic End-of-Month PDF Export check
  useEffect(() => {
    if (!settings || !settings.monthlyPdfAutoExport || orders.length === 0) return;
    const now = new Date();
    const currentMonthKey = now.toISOString().slice(0, 7);
    const tomorrow = new Date(now.getTime() + 86400000);
    const isLastDayOfMonth = tomorrow.getMonth() !== now.getMonth();

    if (isLastDayOfMonth && settings.lastMonthlyExport !== currentMonthKey) {
      const monthOrders = orders.filter((o) =>
        new Date(o.createdAt).toISOString().startsWith(currentMonthKey)
      );
      exportSalesReportPdf(monthOrders, products, settings, currentMonthKey);
      void (async () => {
        const idToken = await getFreshIdToken();
        if (!idToken) return;
        await fetch('/api/admin/settings', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ lastMonthlyExport: currentMonthKey }),
        });
      })();
    }
  }, [settings, orders, products]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
      await fetchOverview();
    } catch (err: any) {
      setAuthError(err.message || 'Gagal masuk dengan Google.');
    }
  };

  const handleEnablePush = async () => {
    if (typeof Notification === 'undefined') {
      setBannerMsg('Browser ini tidak mendukung Web Push Notification.');
      return;
    }
    const perm = await Notification.requestPermission();
    setPushPermission(perm);
    if (perm === 'granted') {
      new Notification('Notifikasi Staf Kebun Aktif', {
        body: 'Anda akan menerima notifikasi otomatis setiap ada pesanan baru.',
        icon: '/pwa-192x192.png',
      });
      setBannerMsg('Notifikasi push staf berhasil diaktifkan.');
    }
  };

  const handleUpdateOrderStatus = async (
    order: OrderRecord,
    orderStatus: string,
    paymentStatus: string
  ) => {
    const idToken = await getFreshIdToken();
    if (!idToken) return;
    try {
      await fetchJson(`/api/admin/orders/${order.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ orderStatus, paymentStatus }),
      });
      setBannerMsg(`Status pesanan ${order.orderCode} diperbarui menjadi ${orderStatus}.`);
      await fetchOverview();
    } catch (err: any) {
      setBannerMsg(err.message || 'Gagal memperbarui status pesanan.');
    }
  };

  const handleSendOrderGmail = (order: OrderRecord) => {
    const accessToken = getWorkspaceAccessToken();
    if (!accessToken) {
      setBannerMsg('Silakan klik "Masuk ulang dengan Google" agar izin pengiriman Gmail aktif.');
      return;
    }
    const recipient = order.customerEmail || settings?.adminEmail || '';
    if (!recipient) {
      setBannerMsg('Pesanan ini tidak memiliki alamat email pelanggan.');
      return;
    }
    const subject = `[${settings?.farmName || 'Kebun ManggungJaya'}] Update Pesanan ${order.orderCode}: ${order.orderStatus}`;
    const body = [
      `Halo ${order.customerName},`,
      '',
      `Status pesanan hasil panen Anda di ${settings?.farmName || 'Kebun ManggungJaya'} telah diperbarui:`,
      `• Kode Pesanan: ${order.orderCode}`,
      `• Status Pesanan: ${order.orderStatus}`,
      `• Status Pembayaran: ${order.paymentStatus} (${order.paymentMethod})`,
      `• Total: ${formatRupiah(order.totalAmount)}`,
      '',
      `Terima kasih telah mendukung hasil panen Desa ManggungJaya, Cilamaya Kulon.`,
    ].join('\n');

    setConfirmDialog({
      title: 'Kirim Email Notifikasi via Gmail',
      description: `Kirim email pembaruan pesanan ${order.orderCode} ke ${recipient} melalui akun Gmail Anda?`,
      confirmLabel: 'Kirim Email Sekarang',
      onConfirm: async () => {
        await sendOrderEmailViaGmail(accessToken, recipient, subject, body);
        const idToken = await getFreshIdToken();
        if (idToken) {
          await fetch('/api/admin/notifications/log-email', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              orderCode: order.orderCode,
              recipient,
              subject,
              status: 'sent',
            }),
          });
        }
        setBannerMsg(`Email notifikasi berhasil dikirim ke ${recipient} via Gmail.`);
        await fetchOverview();
      },
    });
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const idToken = await getFreshIdToken();
    if (!idToken) return;
    try {
      const data = await fetchJson<{ product: Product }>('/api/admin/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          id: editingProductId || undefined,
          sku: prodSku,
          name: prodName,
          category: prodCategory,
          variety: prodVariety,
          unit: prodUnit,
          price: Number(prodPrice),
          stock: Number(prodStock),
          minStockAlert: Number(prodMinAlert),
          harvestSchedule: prodSchedule,
          imageUrl: prodImage,
          description: prodDesc,
          isAvailable: Number(prodStock) > 0,
        }),
      });
      setEditingProductId(null);
      setProdSku('');
      setProdName('');
      setProdVariety('');
      setProdDesc('');
      setBannerMsg(`Produk ${data.product.name} berhasil disimpan ke PostgreSQL.`);
      await fetchOverview();
      onStorefrontDataChanged();
    } catch (err: any) {
      setBannerMsg(err.message || 'Gagal menyimpan produk.');
    }
  };

  const handleEditProduct = (p: Product) => {
    setEditingProductId(p.id);
    setProdSku(p.sku);
    setProdName(p.name);
    setProdCategory(p.category);
    setProdVariety(p.variety);
    setProdUnit(p.unit);
    setProdPrice(String(p.price));
    setProdStock(String(p.stock));
    setProdMinAlert(String(p.minStockAlert));
    setProdSchedule(p.harvestSchedule);
    setProdImage(p.imageUrl);
    setProdDesc(p.description);
  };

  const handleDeleteProduct = async (id: number) => {
    const idToken = await getFreshIdToken();
    if (!idToken) return;
    try {
      await fetchJson(`/api/admin/products/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      setBannerMsg('Produk berhasil dihapus.');
      await fetchOverview();
      onStorefrontDataChanged();
    } catch (err: any) {
      setBannerMsg(err.message || 'Gagal menghapus produk.');
    }
  };

  const handleInventoryApiSync = async (e: React.FormEvent) => {
    e.preventDefault();
    const idToken = await getFreshIdToken();
    if (!idToken) return;
    try {
      const data = await fetchJson<{ syncedCount: number }>('/api/inventory/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          items: [{ sku: syncSku, stock: Number(syncStockVal) }],
        }),
      });
      setBannerMsg(`Sinkronisasi API real-time selesai (${data.syncedCount} SKU diperbarui).`);
      await fetchOverview();
      onStorefrontDataChanged();
    } catch (err: any) {
      setBannerMsg(err.message || 'Sinkronisasi API gagal.');
    }
  };

  const handleCreateGoogleSheet = async () => {
    const accessToken = getWorkspaceAccessToken();
    if (!accessToken) {
      setBannerMsg('Token Google Sheets tidak tersedia. Silakan masuk ulang dengan Google.');
      return;
    }
    setConfirmDialog({
      title: 'Buat Google Sheet Media Galeri Baru',
      description: `Buat spreadsheet baru di Google Drive Anda untuk menyimpan daftar foto panen ${settings?.farmName || 'Kebun ManggungJaya'}?`,
      confirmLabel: 'Buat Google Sheet',
      onConfirm: async () => {
        const res = await createFarmGallerySheet(
          accessToken,
          settings?.farmName || 'Kebun ManggungJaya',
          sheetTabInput || 'GaleriPanen'
        );
        setSheetIdInput(res.spreadsheetId);
        const idToken = await getFreshIdToken();
        if (idToken) {
          await fetch('/api/admin/settings', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              spreadsheetId: res.spreadsheetId,
              sheetTabName: sheetTabInput || 'GaleriPanen',
            }),
          });
        }
        setBannerMsg(`Google Sheet berhasil dibuat (${res.spreadsheetId}) dan ditautkan.`);
        await fetchOverview();
      },
    });
  };

  const handleSyncFromGoogleSheet = async () => {
    const accessToken = getWorkspaceAccessToken();
    if (!accessToken) {
      setBannerMsg('Silakan masuk ulang dengan Google agar akses Google Sheets aktif.');
      return;
    }
    if (!sheetIdInput.trim()) {
      setBannerMsg('Masukkan ID Google Sheet terlebih dahulu atau buat Sheet baru.');
      return;
    }
    try {
      const { tabUsed, rows } = await readGalleryFromSheet(
        accessToken,
        sheetIdInput.trim(),
        sheetTabInput.trim()
      );
      if (rows.length === 0) {
        setBannerMsg(`Tab "${tabUsed}" belum berisi baris foto (kolom A:E mulai baris 2).`);
        return;
      }
      setConfirmDialog({
        title: `Sinkronkan ${rows.length} Foto dari Google Sheets`,
        description: `Ditemukan ${rows.length} baris foto di tab "${tabUsed}". Impor dan perbarui galeri website sekarang?`,
        confirmLabel: 'Sinkronkan Galeri',
        onConfirm: async () => {
          const idToken = await getFreshIdToken();
          if (!idToken) return;
          await fetchJson('/api/admin/gallery/sync-sheets', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ rows }),
          });
          await fetchJson('/api/admin/settings', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              spreadsheetId: sheetIdInput.trim(),
              sheetTabName: tabUsed,
            }),
          });
          setBannerMsg(`${rows.length} foto panen berhasil disinkronkan dari Google Sheets.`);
          await fetchOverview();
          onStorefrontDataChanged();
        },
      });
    } catch (err: any) {
      setBannerMsg(err.message || 'Gagal membaca Google Sheet.');
    }
  };

  const handleAddGalleryPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    const accessToken = getWorkspaceAccessToken();
    const hasSheet = Boolean(sheetIdInput.trim() && accessToken);

    const executeSave = async () => {
      let sheetRowId = '';
      if (hasSheet && accessToken) {
        sheetRowId = await appendGalleryRowToSheet(
          accessToken,
          sheetIdInput.trim(),
          sheetTabInput.trim() || 'GaleriPanen',
          {
            harvestDate: photoDate,
            title: photoTitle,
            category: photoCategory,
            imageUrl: photoUrl,
            caption: photoCaption,
          }
        );
      }

      const idToken = await getFreshIdToken();
      if (!idToken) return;
      await fetchJson('/api/admin/gallery', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          title: photoTitle,
          category: photoCategory,
          imageUrl: photoUrl,
          caption: photoCaption,
          harvestDate: photoDate,
          sheetRowId,
          source: hasSheet ? 'google_sheets' : 'farm_studio',
        }),
      });

      setPhotoTitle('');
      setPhotoCaption('');
      setBannerMsg(
        hasSheet
          ? 'Foto berhasil ditambahkan ke Google Sheet dan galeri website.'
          : 'Foto berhasil ditambahkan ke galeri website.'
      );
      await fetchOverview();
      onStorefrontDataChanged();
    };

    if (hasSheet) {
      setConfirmDialog({
        title: 'Tambahkan Baris ke Google Sheets & Galeri',
        description: `Foto "${photoTitle}" akan ditambahkan ke Google Sheet (${sheetIdInput.slice(0, 12)}...) sekaligus galeri publik.`,
        confirmLabel: 'Simpan ke Sheet & Galeri',
        onConfirm: executeSave,
      });
    } else {
      try {
        await executeSave();
      } catch (err: any) {
        setBannerMsg(err.message || 'Gagal menyimpan foto galeri.');
      }
    }
  };

  const handleSaveAppearance = async (e: React.FormEvent) => {
    e.preventDefault();
    const idToken = await getFreshIdToken();
    if (!idToken) return;
    try {
      const data = await fetchJson<{ settings: SiteSettings }>('/api/admin/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(formSettings),
      });
      setSettings(data.settings);
      onSettingsUpdated(data.settings);
      setBannerMsg('Identitas visual dan pengaturan kebun berhasil diperbarui.');
      await fetchOverview();
    } catch (err: any) {
      setBannerMsg(err.message || 'Gagal menyimpan pengaturan tampilan.');
    }
  };

  const handleUpdateUserRole = async (userId: number, role: string, isActive: boolean) => {
    const idToken = await getFreshIdToken();
    if (!idToken) return;
    try {
      const data = await fetchJson<{ user: UserRecord }>(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ role, isActive }),
      });
      setBannerMsg(`Peran pengguna ${data.user.email} diperbarui menjadi ${role}.`);
      await fetchOverview();
    } catch (err: any) {
      setBannerMsg(err.message || 'Gagal memperbarui peran pengguna.');
    }
  };

  const handleMarkNotificationsRead = async () => {
    const idToken = await getFreshIdToken();
    if (!idToken) return;
    try {
      await fetchJson('/api/admin/notifications/mark-read', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      await fetchOverview();
    } catch (err: any) {
      setBannerMsg(err.message || 'Gagal menandai notifikasi.');
    }
  };

  // Analytics computed metrics
  const analytics = useMemo(() => {
    const validOrders = orders.filter((o) => o.orderStatus !== 'Dibatalkan');
    const totalRevenue = validOrders.reduce((s, o) => s + o.totalAmount, 0);
    const activeOrdersCount = orders.filter(
      (o) => o.orderStatus === 'Baru' || o.orderStatus === 'Diproses' || o.orderStatus === 'Siap Kirim'
    ).length;
    const lowStockProducts = products.filter((p) => p.stock <= p.minStockAlert);

    // Group daily revenue (last 7 days)
    const dayMap: Record<string, number> = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      dayMap[d] = 0;
    }
    for (const o of validOrders) {
      const dayKey = new Date(o.createdAt).toISOString().slice(0, 10);
      if (dayMap[dayKey] !== undefined) {
        dayMap[dayKey] += o.totalAmount;
      }
    }
    const dailySeries = Object.entries(dayMap).map(([date, amount]) => ({
      date: date.slice(5),
      amount,
    }));

    const catTotals: Record<string, number> = { Pisang: 0, Sayuran: 0, Kelapa: 0 };
    for (const o of validOrders) {
      for (const item of o.items || []) {
        const prod = products.find((p) => p.id === item.productId);
        const cat = prod?.category || 'Lainnya';
        catTotals[cat] = (catTotals[cat] || 0) + item.subtotal;
      }
    }

    return {
      totalRevenue,
      activeOrdersCount,
      lowStockCount: lowStockProducts.length,
      unreadNotifs: notifications.filter((n) => !n.isRead).length,
      dailySeries,
      catTotals,
    };
  }, [orders, products, notifications]);

  const filteredReportOrders = useMemo(() => {
    if (!reportMonth) return orders;
    return orders.filter((o) => new Date(o.createdAt).toISOString().startsWith(reportMonth));
  }, [orders, reportMonth]);

  if (!firebaseUser) {
    return (
      <div className="max-w-lg mx-auto my-16 px-6">
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center space-y-5">
          <div className="mx-auto w-12 h-12 rounded-xl bg-stone-100 flex items-center justify-center text-stone-800">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-stone-900">
              Panel Admin Kebun ManggungJaya
            </h1>
            <p className="text-sm text-stone-600 mt-2 leading-relaxed">
              Masuk dengan akun Google terdaftar untuk mengelola stok tanaman, pesanan masuk, sinkronisasi Google Sheets, notifikasi email Gmail, serta ekspor laporan PDF &amp; Excel.
            </p>
          </div>
          {authError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
              {authError}
            </div>
          )}
          <div className="pt-1 flex justify-center">
            <GoogleSignInButton onClick={handleSignIn} label="Masuk dengan Google (Admin)" />
          </div>
        </div>
      </div>
    );
  }

  if (authError && currentUserRole !== 'owner' && currentUserRole !== 'staff') {
    return (
      <div className="max-w-lg mx-auto my-16 px-6">
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center space-y-4">
          <p className="text-sm text-red-800 font-medium">{authError}</p>
          <button
            type="button"
            onClick={() => signOutUser()}
            className="inline-flex items-center gap-2 rounded-lg border border-stone-300 px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <LogOut className="w-4 h-4" />
            Keluar &amp; Ganti Akun
          </button>
        </div>
      </div>
    );
  }

  const NAV_ITEMS: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'analytics', label: 'Analitik Real-Time', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'orders', label: `Pesanan (${orders.length})`, icon: <ShoppingCart className="w-4 h-4" /> },
    { id: 'inventory', label: 'Stok & Sync API', icon: <Package className="w-4 h-4" /> },
    { id: 'gallery', label: 'Galeri & Sheets', icon: <ImageIcon className="w-4 h-4" /> },
    { id: 'reports', label: 'Laporan PDF & Excel', icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: 'appearance', label: 'Kustomisasi Tema', icon: <Palette className="w-4 h-4" /> },
    { id: 'users', label: 'Pengguna & Audit', icon: <Users className="w-4 h-4" /> },
  ];

  const maxDaily = Math.max(1, ...analytics.dailySeries.map((d) => d.amount));

  return (
    <div className="min-h-[calc(100vh-65px)] bg-[#FAFAF9] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-stone-200 bg-white p-4 flex flex-col justify-between">
        <div>
          <div className="px-2 pb-4 mb-3 border-b border-stone-200">
            <p className="text-xs font-medium text-stone-500">Masuk sebagai ({currentUserRole || 'staf'})</p>
            <p className="text-xs font-semibold text-stone-900 truncate mt-0.5">
              {firebaseUser.email}
            </p>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="hidden lg:block pt-4 border-t border-stone-200 space-y-2">
          {!getWorkspaceAccessToken() && (
            <button
              type="button"
              onClick={handleSignIn}
              className="w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100 transition-colors"
            >
              Aktifkan Token Sheets &amp; Gmail
            </button>
          )}
          <button
            type="button"
            onClick={() => signOutUser()}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-stone-600 hover:bg-stone-100 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Keluar Akun
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 p-6 lg:p-8 max-w-6xl space-y-6 overflow-x-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs text-stone-500">
              Dashboard Operasional · {settings?.farmName || 'Kebun ManggungJaya'}
            </p>
            <h1 className="font-display text-2xl font-bold text-stone-900">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleEnablePush}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                pushPermission === 'granted'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              {pushPermission === 'granted' ? 'Notifikasi Push Aktif' : 'Aktifkan Push Staf'}
            </button>
            <button
              type="button"
              onClick={() => fetchOverview()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Segarkan
            </button>
          </div>
        </div>

        {bannerMsg && (
          <div className="flex items-center justify-between gap-4 rounded-lg border border-stone-300 bg-white px-4 py-3 text-xs text-stone-800">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              {bannerMsg}
            </span>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              className="text-stone-400 hover:text-stone-700 font-medium"
            >
              Tutup
            </button>
          </div>
        )}

        {/* TAB 1: ANALYTICS */}
        {activeTab === 'analytics' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-stone-200 bg-white p-5">
                <p className="text-xs text-stone-500">Total Pendapatan</p>
                <p className="mt-1.5 text-xl font-bold text-stone-900 tabular-nums">
                  {formatRupiah(analytics.totalRevenue)}
                </p>
                <p className="mt-1 text-[11px] text-stone-500">Dari {orders.length} transaksi</p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-5">
                <p className="text-xs text-stone-500">Pesanan Perlu Diproses</p>
                <p className="mt-1.5 text-xl font-bold text-stone-900 tabular-nums">
                  {analytics.activeOrdersCount}
                </p>
                <p className="mt-1 text-[11px] text-stone-500">Sinkron real-time SSE</p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-5">
                <p className="text-xs text-stone-500">Peringatan Stok Menipis</p>
                <p className="mt-1.5 text-xl font-bold text-amber-700 tabular-nums">
                  {analytics.lowStockCount} SKU
                </p>
                <p className="mt-1 text-[11px] text-stone-500">Di bawah batas minimum</p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-5">
                <p className="text-xs text-stone-500">Notifikasi Belum Dibaca</p>
                <p className="mt-1.5 text-xl font-bold text-stone-900 tabular-nums">
                  {analytics.unreadNotifs}
                </p>
                <p className="mt-1 text-[11px] text-stone-500">Push, WhatsApp &amp; Gmail</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* 7-Day Revenue SVG Chart */}
              <div className="lg:col-span-8 rounded-xl border border-stone-200 bg-white p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900">
                      Tren Penjualan 7 Hari Terakhir
                    </h2>
                    <p className="text-xs text-stone-500">
                      Diperbarui langsung dari PostgreSQL
                    </p>
                  </div>
                </div>
                <div className="h-56 flex items-end gap-3 pt-4 border-b border-stone-200 pb-2">
                  {analytics.dailySeries.map((day) => {
                    const heightPct = Math.max(6, Math.round((day.amount / maxDaily) * 100));
                    return (
                      <div key={day.date} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                        <span className="text-[10px] text-stone-500 tabular-nums">
                          {day.amount > 0 ? `${Math.round(day.amount / 1000)}rb` : '0'}
                        </span>
                        <div
                          className="w-full max-w-[44px] rounded-t-md transition-all"
                          style={{
                            height: `${heightPct}%`,
                            backgroundColor:
                              day.amount > 0 ? settings?.primaryColor || '#1E3F20' : '#E7E5E4',
                          }}
                          title={`${day.date}: ${formatRupiah(day.amount)}`}
                        />
                        <span className="text-[11px] font-mono-tabular text-stone-600">{day.date}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Category Revenue Breakdown */}
              <div className="lg:col-span-4 rounded-xl border border-stone-200 bg-white p-6 space-y-4">
                <h2 className="text-sm font-semibold text-stone-900">Kontribusi Komoditas</h2>
                <div className="space-y-3">
                  {Object.entries(analytics.catTotals).map(([cat, total]) => {
                    const pct =
                      analytics.totalRevenue > 0
                        ? Math.round((total / analytics.totalRevenue) * 100)
                        : 0;
                    return (
                      <div key={cat} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-stone-800">{cat}</span>
                          <span className="tabular-nums text-stone-600">
                            {formatRupiah(total)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-stone-100 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: settings?.accentColor || '#D97706',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Staff Push & Auto Notification Log */}
            <div className="rounded-xl border border-stone-200 bg-white p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-stone-900">
                  Log Notifikasi Otomatis (Push, WhatsApp &amp; Email)
                </h2>
                <button
                  type="button"
                  onClick={handleMarkNotificationsRead}
                  className="text-xs font-medium text-stone-600 hover:text-stone-900 underline"
                >
                  Tandai semua dibaca
                </button>
              </div>
              <div className="divide-y divide-stone-100">
                {notifications.slice(0, 8).map((n) => (
                  <div key={n.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-stone-900">
                        {n.title}{' '}
                        <span className="font-normal text-stone-500">
                          · Saluran: {n.channel.toUpperCase()} ({n.deliveryStatus})
                        </span>
                      </p>
                      <p className="text-stone-600 mt-0.5">{n.message}</p>
                    </div>
                    <span className="text-[11px] font-mono-tabular text-stone-400 shrink-0">
                      {new Date(n.createdAt).toLocaleString('id-ID')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ORDERS */}
        {activeTab === 'orders' && (
          <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Kode &amp; Tanggal</th>
                    <th className="py-3 px-4 font-semibold">Pelanggan (Terdekripsi)</th>
                    <th className="py-3 px-4 font-semibold">Item Dibeli</th>
                    <th className="py-3 px-4 font-semibold text-right">Total</th>
                    <th className="py-3 px-4 font-semibold">Pembayaran</th>
                    <th className="py-3 px-4 font-semibold">Status Pesanan</th>
                    <th className="py-3 px-4 font-semibold">Notifikasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {orders.map((order) => (
                    <tr key={order.id} className="hover:bg-stone-50/70 align-top">
                      <td className="py-3.5 px-4">
                        <p className="font-mono-tabular font-semibold text-stone-900">
                          {order.orderCode}
                        </p>
                        <p className="text-[11px] text-stone-500 mt-0.5 tabular-nums">
                          {new Date(order.createdAt).toLocaleString('id-ID')}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 max-w-[220px]">
                        <p className="font-semibold text-stone-900">{order.customerName}</p>
                        <p className="text-[11px] font-mono-tabular text-stone-600">
                          {order.customerPhone}
                        </p>
                        <p className="text-[11px] text-stone-500 mt-0.5 line-clamp-2">
                          {order.deliveryAddress}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <ul className="space-y-0.5 text-stone-700">
                          {order.items.map((item) => (
                            <li key={item.id} className="tabular-nums">
                              {item.productName} × {item.quantity} {item.unit}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-stone-900">
                        {formatRupiah(order.totalAmount)}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-stone-800 font-medium">{order.paymentMethod}</p>
                        <select
                          value={order.paymentStatus}
                          onChange={(e) =>
                            handleUpdateOrderStatus(order, order.orderStatus, e.target.value)
                          }
                          className="mt-1 rounded border border-stone-300 bg-white px-2 py-1 text-[11px]"
                        >
                          <option value="Menunggu Pembayaran">Menunggu Pembayaran</option>
                          <option value="Lunas">Lunas</option>
                          <option value="Gagal">Gagal</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          value={order.orderStatus}
                          onChange={(e) =>
                            handleUpdateOrderStatus(order, e.target.value, order.paymentStatus)
                          }
                          className="rounded border border-stone-300 bg-white px-2 py-1 text-[11px] font-medium"
                        >
                          <option value="Baru">Baru</option>
                          <option value="Diproses">Diproses</option>
                          <option value="Siap Kirim">Siap Kirim</option>
                          <option value="Selesai">Selesai</option>
                          <option value="Dibatalkan">Dibatalkan</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`https://wa.me/${order.customerPhone.replace(/^0/, '62').replace(/\D/g, '')}?text=${encodeURIComponent(
                              `Halo ${order.customerName}, status pesanan ${order.orderCode} di ${settings?.farmName || 'Kebun ManggungJaya'} saat ini: ${order.orderStatus} (Pembayaran: ${order.paymentStatus}).`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-stone-300 px-2 py-1 text-[11px] text-emerald-800 hover:bg-emerald-50"
                            title="Kirim Update via WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            WA
                          </a>
                          <button
                            type="button"
                            onClick={() => handleSendOrderGmail(order)}
                            className="inline-flex items-center gap-1 rounded border border-stone-300 px-2 py-1 text-[11px] text-stone-700 hover:bg-stone-100"
                            title="Kirim Email via Gmail"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            Email
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: INVENTORY & REAL-TIME API SYNC */}
        {activeTab === 'inventory' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-6">
              <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                      <tr>
                        <th className="py-3 px-4 font-semibold">SKU</th>
                        <th className="py-3 px-4 font-semibold">Tanaman &amp; Varietas</th>
                        <th className="py-3 px-4 font-semibold text-right">Harga</th>
                        <th className="py-3 px-4 font-semibold text-right">Stok</th>
                        <th className="py-3 px-4 font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {products.map((p) => (
                        <tr key={p.id} className="hover:bg-stone-50">
                          <td className="py-3 px-4 font-mono-tabular text-stone-600">{p.sku}</td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-stone-900">{p.name}</p>
                            <p className="text-[11px] text-stone-500">
                              {p.category} · {p.variety}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums font-medium">
                            {formatRupiah(p.price)} / {p.unit}
                          </td>
                          <td
                            className={`py-3 px-4 text-right tabular-nums font-semibold ${
                              p.stock <= p.minStockAlert ? 'text-amber-700' : 'text-stone-900'
                            }`}
                          >
                            {p.stock} {p.unit}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleEditProduct(p)}
                                className="text-xs font-medium text-emerald-900 underline"
                              >
                                Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(p.id)}
                                className="text-stone-400 hover:text-red-600"
                                aria-label="Hapus produk"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Real-time API Inventory Sync */}
              <form
                onSubmit={handleInventoryApiSync}
                className="rounded-xl border border-stone-200 bg-white p-5 space-y-4"
              >
                <div>
                  <h2 className="text-sm font-semibold text-stone-900">
                    Integrasi API Sinkronisasi Inventaris Real-Time
                  </h2>
                  <p className="text-xs text-stone-500 mt-1">
                    Endpoint <code className="font-mono-tabular bg-stone-100 px-1.5 py-0.5 rounded">POST /api/inventory/sync</code> memperbarui stok PostgreSQL dan menyiarkan pembaruan ke seluruh etalase secara langsung.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">SKU Produk</label>
                    <select
                      value={syncSku}
                      onChange={(e) => setSyncSku(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs font-mono-tabular"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.sku}>
                          {p.sku} — {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Stok Baru</label>
                    <input
                      type="number"
                      min={0}
                      value={syncStockVal}
                      onChange={(e) => setSyncStockVal(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs tabular-nums"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-stone-900 text-white px-4 py-2 text-xs font-semibold hover:bg-stone-800 transition-colors"
                  >
                    Sinkronkan SKU Sekarang
                  </button>
                </div>
              </form>
            </div>

            {/* Add / Edit Product Form */}
            <form
              onSubmit={handleSaveProduct}
              className="lg:col-span-4 rounded-xl border border-stone-200 bg-white p-5 space-y-3.5 h-fit"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-stone-900">
                  {editingProductId ? 'Edit Varietas Tanaman' : 'Tambah Tanaman Baru'}
                </h2>
                {editingProductId && (
                  <button
                    type="button"
                    onClick={() => setEditingProductId(null)}
                    className="text-xs text-stone-500 underline"
                  >
                    Batal
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">SKU *</label>
                  <input
                    type="text"
                    required
                    value={prodSku}
                    onChange={(e) => setProdSku(e.target.value)}
                    placeholder="KMJ-PSG-04"
                    className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Kategori</label>
                  <select
                    value={prodCategory}
                    onChange={(e) => setProdCategory(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="Pisang">Pisang</option>
                    <option value="Sayuran">Sayuran</option>
                    <option value="Kelapa">Kelapa</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Nama Produk *</label>
                <input
                  type="text"
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Pisang Tanduk ManggungJaya"
                  className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Varietas</label>
                  <input
                    type="text"
                    value={prodVariety}
                    onChange={(e) => setProdVariety(e.target.value)}
                    placeholder="Tanduk Super"
                    className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Satuan *</label>
                  <input
                    type="text"
                    required
                    value={prodUnit}
                    onChange={(e) => setProdUnit(e.target.value)}
                    placeholder="sisir / kg / ikat / butir"
                    className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Harga (Rp)</label>
                  <input
                    type="number"
                    required
                    min={500}
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Stok</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={prodStock}
                    onChange={(e) => setProdStock(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Min Alert</label>
                  <input
                    type="number"
                    min={1}
                    value={prodMinAlert}
                    onChange={(e) => setProdMinAlert(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Jadwal Panen</label>
                <input
                  type="text"
                  value={prodSchedule}
                  onChange={(e) => setProdSchedule(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">URL Gambar</label>
                <input
                  type="text"
                  value={prodImage}
                  onChange={(e) => setProdImage(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Deskripsi</label>
                <textarea
                  rows={2}
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                />
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-4 text-xs font-semibold text-white"
                style={{ backgroundColor: settings?.primaryColor || '#1E3F20' }}
              >
                <Plus className="w-4 h-4" />
                {editingProductId ? 'Perbarui Produk' : 'Simpan Produk'}
              </button>
            </form>
          </div>
        )}

        {/* TAB 4: GALLERY & GOOGLE SHEETS MEDIA SYNC */}
        {activeTab === 'gallery' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-stone-900">
                    Penyimpanan Media Galeri via Google Sheets
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Simpan daftar URL foto panen harian pada kolom <code className="font-mono-tabular bg-stone-100 px-1 rounded">Tanggal | Judul | Kategori | URL Foto | Catatan</code> di Google Sheets.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCreateGoogleSheet}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                  Buat Google Sheet Baru
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Google Spreadsheet ID
                  </label>
                  <input
                    type="text"
                    value={sheetIdInput}
                    onChange={(e) => setSheetIdInput(e.target.value)}
                    placeholder="Tempel ID Spreadsheet..."
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Nama Tab</label>
                  <input
                    type="text"
                    value={sheetTabInput}
                    onChange={(e) => setSheetTabInput(e.target.value)}
                    placeholder="GaleriPanen"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSyncFromGoogleSheet}
                  className="rounded-lg py-2 px-4 text-xs font-semibold text-white transition-colors"
                  style={{ backgroundColor: settings?.primaryColor || '#1E3F20' }}
                >
                  Sinkronkan Foto dari Google Sheet
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleAddGalleryPhoto}
                className="lg:col-span-4 rounded-xl border border-stone-200 bg-white p-5 space-y-3.5 h-fit"
              >
                <h3 className="text-sm font-semibold text-stone-900">Tambah Foto Panen Harian</h3>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Judul Foto *</label>
                  <input
                    type="text"
                    required
                    value={photoTitle}
                    onChange={(e) => setPhotoTitle(e.target.value)}
                    placeholder="Mis. Panen Kelapa Muda Pagi"
                    className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Kategori</label>
                    <select
                      value={photoCategory}
                      onChange={(e) => setPhotoCategory(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
                    >
                      <option value="Panen Harian">Panen Harian</option>
                      <option value="Pisang">Pisang</option>
                      <option value="Sayuran">Sayuran</option>
                      <option value="Kelapa">Kelapa</option>
                      <option value="Lahan Kebun">Lahan Kebun</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Tanggal</label>
                    <input
                      type="date"
                      value={photoDate}
                      onChange={(e) => setPhotoDate(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">URL Foto (https://) *</label>
                  <input
                    type="text"
                    required
                    value={photoUrl}
                    onChange={(e) => setPhotoUrl(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Catatan Kesegaran</label>
                  <textarea
                    rows={2}
                    value={photoCaption}
                    onChange={(e) => setPhotoCaption(e.target.value)}
                    placeholder="Keterangan waktu petik dan kondisi kesegaran..."
                    className="w-full rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-stone-900 text-white py-2 text-xs font-semibold hover:bg-stone-800"
                >
                  Simpan Foto ke Galeri
                </button>
              </form>

              <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {gallery.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-xl border border-stone-200 bg-white overflow-hidden flex flex-col"
                  >
                    <img
                      src={g.imageUrl}
                      alt={g.title}
                      referrerPolicy="no-referrer"
                      className="aspect-[4/3] w-full object-cover bg-stone-100"
                    />
                    <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <p className="text-[11px] text-stone-500 tabular-nums">
                          {g.harvestDate} · {g.category} · {g.source}
                        </p>
                        <p className="text-sm font-semibold text-stone-900 mt-0.5">{g.title}</p>
                        <p className="text-xs text-stone-600 mt-1 line-clamp-2">{g.caption}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const idToken = await getFreshIdToken();
                          if (!idToken) return;
                          try {
                            await fetchJson(`/api/admin/gallery/${g.id}`, {
                              method: 'DELETE',
                              headers: { Authorization: `Bearer ${idToken}` },
                            });
                            await fetchOverview();
                            onStorefrontDataChanged();
                          } catch (err: any) {
                            setBannerMsg(err.message || 'Gagal menghapus foto.');
                          }
                        }}
                        className="self-end text-xs text-red-700 hover:underline"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: REPORTS (PDF & EXCEL + AUTO END-OF-MONTH) */}
        {activeTab === 'reports' && settings && (
          <div className="space-y-6">
            <div className="rounded-xl border border-stone-200 bg-white p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-stone-900">
                    Ekspor Laporan Penjualan &amp; Stok Berkala
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Unduh rekap transaksi dan inventaris tanaman dalam format PDF resmi atau Excel (.xlsx).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="month"
                    value={reportMonth}
                    onChange={(e) => setReportMonth(e.target.value)}
                    className="rounded-lg border border-stone-300 px-3 py-2 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      exportSalesReportPdf(
                        filteredReportOrders,
                        products,
                        settings,
                        reportMonth || 'Semua-Periode'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg py-2 px-4 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                    style={{ backgroundColor: settings.primaryColor || '#1E3F20' }}
                  >
                    <FileText className="w-4 h-4" />
                    Ekspor PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportSalesReportExcel(
                        filteredReportOrders,
                        products,
                        settings,
                        reportMonth || 'Semua-Periode'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white py-2 px-4 text-xs font-semibold text-stone-800 hover:bg-stone-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    Ekspor Excel (.xlsx)
                  </button>
                </div>
              </div>

              <div className="border-t border-stone-200 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="text-xs">
                  <p className="font-semibold text-stone-900">
                    Otomatisasi Ekspor PDF Setiap Akhir Bulan
                  </p>
                  <p className="text-stone-500 mt-0.5">
                    Sistem memeriksa tanggal akhir bulan secara otomatis dan mengunduh PDF rekap bulanan.
                    {settings.lastMonthlyExport && ` Terakhir diekspor: ${settings.lastMonthlyExport}.`}
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-800 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={settings.monthlyPdfAutoExport}
                    onChange={async (e) => {
                      const idToken = await getFreshIdToken();
                      if (!idToken) return;
                      try {
                        await fetchJson('/api/admin/settings', {
                          method: 'PATCH',
                          headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${idToken}`,
                          },
                          body: JSON.stringify({ monthlyPdfAutoExport: e.target.checked }),
                        });
                        await fetchOverview();
                      } catch (err: any) {
                        setBannerMsg(err.message || 'Gagal memperbarui pengaturan ekspor.');
                      }
                    }}
                    className="accent-emerald-800 w-4 h-4"
                  />
                  Aktifkan Otomatisasi Akhir Bulan
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 bg-white p-6">
              <h3 className="text-sm font-semibold text-stone-900 mb-3">
                Pratinjau Transaksi Periode ({reportMonth || 'Semua'})
              </h3>
              <p className="text-xs text-stone-500 mb-4 tabular-nums">
                Menampilkan {filteredReportOrders.length} pesanan · Total Nilai:{' '}
                <strong className="text-stone-900">
                  {formatRupiah(
                    filteredReportOrders
                      .filter((o) => o.orderStatus !== 'Dibatalkan')
                      .reduce((s, o) => s + o.totalAmount, 0)
                  )}
                </strong>
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Kode</th>
                      <th className="py-2.5 px-3 font-semibold">Pelanggan</th>
                      <th className="py-2.5 px-3 font-semibold">Pembayaran</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredReportOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="py-2.5 px-3 font-mono-tabular">{o.orderCode}</td>
                        <td className="py-2.5 px-3">{o.customerName}</td>
                        <td className="py-2.5 px-3">
                          {o.paymentMethod} ({o.paymentStatus})
                        </td>
                        <td className="py-2.5 px-3">{o.orderStatus}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-medium">
                          {formatRupiah(o.totalAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: APPEARANCE & BRANDING */}
        {activeTab === 'appearance' && (
          <form
            onSubmit={handleSaveAppearance}
            className="rounded-xl border border-stone-200 bg-white p-6 space-y-5 max-w-2xl"
          >
            <div>
              <h2 className="text-sm font-semibold text-stone-900">
                Kustomisasi Identitas Visual &amp; Kontak Kebun
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Perubahan warna dan profil akan langsung diterapkan di seluruh antarmuka pelanggan.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Nama Kebun</label>
                <input
                  type="text"
                  value={formSettings.farmName || ''}
                  onChange={(e) => setFormSettings((s) => ({ ...s, farmName: e.target.value }))}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Nomor WhatsApp Admin (628...)
                </label>
                <input
                  type="text"
                  value={formSettings.whatsappNumber || ''}
                  onChange={(e) =>
                    setFormSettings((s) => ({ ...s, whatsappNumber: e.target.value }))
                  }
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs font-mono-tabular"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Tagline Kebun</label>
              <input
                type="text"
                value={formSettings.tagline || ''}
                onChange={(e) => setFormSettings((s) => ({ ...s, tagline: e.target.value }))}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Alamat Lengkap Lokasi Kebun
              </label>
              <input
                type="text"
                value={formSettings.addressText || ''}
                onChange={(e) => setFormSettings((s) => ({ ...s, addressText: e.target.value }))}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Warna Utama (Tombol &amp; Penanda)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={formSettings.primaryColor || '#1E3F20'}
                    onChange={(e) =>
                      setFormSettings((s) => ({ ...s, primaryColor: e.target.value }))
                    }
                    className="h-9 w-12 rounded border border-stone-300 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={formSettings.primaryColor || '#1E3F20'}
                    onChange={(e) =>
                      setFormSettings((s) => ({ ...s, primaryColor: e.target.value }))
                    }
                    className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Warna Aksen (Grafik &amp; Sorotan)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={formSettings.accentColor || '#D97706'}
                    onChange={(e) =>
                      setFormSettings((s) => ({ ...s, accentColor: e.target.value }))
                    }
                    className="h-9 w-12 rounded border border-stone-300 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={formSettings.accentColor || '#D97706'}
                    onChange={(e) =>
                      setFormSettings((s) => ({ ...s, accentColor: e.target.value }))
                    }
                    className="flex-1 rounded-lg border border-stone-300 px-3 py-2 text-xs font-mono-tabular"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Label Gateway Pembayaran Pihak Ketiga
              </label>
              <input
                type="text"
                value={formSettings.paymentGatewayProvider || ''}
                onChange={(e) =>
                  setFormSettings((s) => ({ ...s, paymentGatewayProvider: e.target.value }))
                }
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"
              />
            </div>

            <button
              type="submit"
              className="rounded-lg py-2.5 px-5 text-xs font-semibold text-white"
              style={{ backgroundColor: formSettings.primaryColor || '#1E3F20' }}
            >
              Simpan Perubahan Tampilan
            </button>
          </form>
        )}

        {/* TAB 7: USERS & AUDIT LOGS */}
        {activeTab === 'users' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-stone-900">Manajemen Pengguna &amp; Peran</h2>
                  <p className="text-xs text-stone-500">
                    Kontrol akses berbasis peran (Owner, Staff, Customer) terhubung Firebase Auth.
                  </p>
                </div>
                <span className="text-xs text-stone-500 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  Enkripsi PII: AES-256-GCM Aktif
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Nama</th>
                      <th className="py-3 px-4 font-semibold">Email</th>
                      <th className="py-3 px-4 font-semibold">Peran</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {usersList.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 px-4 font-medium text-stone-900">{u.displayName}</td>
                        <td className="py-3 px-4 font-mono-tabular text-stone-600">{u.email}</td>
                        <td className="py-3 px-4">
                          <select
                            disabled={currentUserRole !== 'owner'}
                            value={u.role}
                            onChange={(e) => handleUpdateUserRole(u.id, e.target.value, u.isActive)}
                            className="rounded border border-stone-300 bg-white px-2 py-1 text-xs disabled:opacity-60"
                          >
                            <option value="owner">Owner (Pemilik)</option>
                            <option value="staff">Staff Kebun</option>
                            <option value="customer">Customer</option>
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            disabled={currentUserRole !== 'owner'}
                            onClick={() => handleUpdateUserRole(u.id, u.role, !u.isActive)}
                            className={`text-xs font-medium underline disabled:opacity-50 ${
                              u.isActive ? 'text-emerald-800' : 'text-red-700'
                            }`}
                          >
                            {u.isActive ? 'Aktif' : 'Nonaktif'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200 flex items-center gap-2">
                <Activity className="w-4 h-4 text-stone-700" />
                <h2 className="text-sm font-semibold text-stone-900">
                  Log Aktivitas &amp; Audit Keamanan Data
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Waktu</th>
                      <th className="py-2.5 px-4 font-semibold">Aktor</th>
                      <th className="py-2.5 px-4 font-semibold">Aksi</th>
                      <th className="py-2.5 px-4 font-semibold">Entitas</th>
                      <th className="py-2.5 px-4 font-semibold">Rincian Audit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-stone-50">
                        <td className="py-2.5 px-4 font-mono-tabular text-[11px] text-stone-500 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="font-medium text-stone-900">{log.actorEmail}</span>{' '}
                          <span className="text-stone-500">({log.actorRole})</span>
                        </td>
                        <td className="py-2.5 px-4 font-mono-tabular text-[11px] text-stone-800">
                          {log.action}
                        </td>
                        <td className="py-2.5 px-4 font-mono-tabular text-[11px] text-stone-600">
                          {log.entityType}:{log.entityId}
                        </td>
                        <td className="py-2.5 px-4 text-stone-700">{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Dialog for Google Sheets & Gmail Mutations */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 border border-stone-200 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-stone-900">{confirmDialog.title}</h3>
            <p className="text-xs text-stone-600 leading-relaxed">{confirmDialog.description}</p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await confirmDialog.onConfirm();
                    setConfirmDialog(null);
                  } catch (err: any) {
                    setBannerMsg(err.message || 'Operasi gagal.');
                    setConfirmDialog(null);
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
                className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
              >
                {confirmBusy ? 'Memproses...' : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

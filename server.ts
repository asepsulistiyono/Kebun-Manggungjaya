import 'dotenv/config';
import express from 'express';
import path from 'path';
import {
  addGalleryPhotoAdmin,
  addReviewPublic,
  confirmOrderPayment,
  deleteGalleryPhotoAdmin,
  deleteProductAdmin,
  getAdminOverviewData,
  getStorefrontData,
  getUserOrders,
  logEmailDispatchAdmin,
  markNotificationsReadAdmin,
  syncGalleryFromSheetsAdmin,
  syncInventoryBySku,
  updateOrderStatusAdmin,
  updateSiteSettingsAdmin,
  updateUserRoleAdmin,
  upsertProductAdmin,
  createOrderTransaction,
} from './src/db/queries.ts';
import { optionalAuth, requireAdmin, requireAuth } from './src/middleware/auth.ts';
import type { AuthRequest } from './src/middleware/auth.ts';
import { broadcastEvent, registerSseClient } from './src/lib/events.ts';

function isSafeImageUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '2mb' }));

  // Security headers compatible with AI Studio iframe embedding
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Real-time Server-Sent Events stream for live inventory & order alerts
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    registerSseClient(res);
  });

  // Public Storefront data
  app.get('/api/storefront', async (_req, res) => {
    try {
      const data = await getStorefrontData();
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Gagal memuat etalase kebun.' });
    }
  });

  // Public Checkout & Order Creation
  app.post('/api/orders', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const {
        customerName,
        customerPhone,
        customerEmail,
        deliveryAddress,
        deliveryMethod,
        paymentMethod,
        notes,
        items,
      } = req.body || {};

      if (
        typeof customerName !== 'string' ||
        customerName.trim().length < 2 ||
        typeof customerPhone !== 'string' ||
        customerPhone.trim().length < 8 ||
        typeof deliveryAddress !== 'string' ||
        deliveryAddress.trim().length < 5 ||
        !Array.isArray(items) ||
        items.length === 0
      ) {
        return res.status(400).json({
          error: 'Mohon lengkapi nama, nomor WhatsApp, alamat pengiriman, dan minimal 1 item keranjang.',
        });
      }

      const sanitizedItems = items.map((i: any) => ({
        productId: Number(i.productId),
        quantity: Math.max(1, Math.floor(Number(i.quantity))),
      }));

      if (sanitizedItems.some((i) => !Number.isInteger(i.productId) || i.quantity <= 0)) {
        return res.status(400).json({ error: 'Format item pesanan tidak valid.' });
      }

      const result = await createOrderTransaction({
        userId: req.authUser?.dbUserId,
        customerName: customerName.trim().slice(0, 120),
        customerPhone: customerPhone.trim().slice(0, 30),
        customerEmail: typeof customerEmail === 'string' ? customerEmail.trim().slice(0, 120) : '',
        deliveryAddress: deliveryAddress.trim().slice(0, 400),
        deliveryMethod: typeof deliveryMethod === 'string' ? deliveryMethod.slice(0, 60) : 'Kurir Kebun',
        paymentMethod: typeof paymentMethod === 'string' ? paymentMethod.slice(0, 60) : 'QRIS Instan',
        notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
        items: sanitizedItems,
      });

      broadcastEvent('order_new', {
        orderCode: result.order.orderCode,
        customerName: result.order.customerName,
        totalAmount: result.order.totalAmount,
        paymentMethod: result.order.paymentMethod,
      });
      broadcastEvent('inventory_updated', { reason: 'order_created' });

      res.status(201).json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Gagal membuat pesanan.' });
    }
  });

  // Third-Party Payment Gateway Confirmation / Instant Callback
  app.post('/api/payments/confirm', async (req, res) => {
    try {
      const expectedWebhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;
      const providedSecret = req.headers['x-payment-signature'];
      if (expectedWebhookSecret && providedSecret && providedSecret !== expectedWebhookSecret) {
        return res.status(401).json({ error: 'Signature webhook pembayaran tidak valid.' });
      }

      const { orderCode, paymentRef } = req.body || {};
      if (typeof orderCode !== 'string' || !orderCode) {
        return res.status(400).json({ error: 'Kode pesanan wajib diisi.' });
      }

      const updated = await confirmOrderPayment(orderCode.trim(), String(paymentRef || '').trim());
      broadcastEvent('order_updated', {
        orderCode: updated.orderCode,
        paymentStatus: updated.paymentStatus,
        orderStatus: updated.orderStatus,
      });
      res.json({ order: updated });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Konfirmasi pembayaran gagal.' });
    }
  });

  // Public Review Submission
  app.post('/api/reviews', async (req, res) => {
    try {
      const { customerName, customerRole, rating, comment, productName } = req.body || {};
      if (
        typeof customerName !== 'string' ||
        customerName.trim().length < 2 ||
        typeof comment !== 'string' ||
        comment.trim().length < 8
      ) {
        return res.status(400).json({
          error: 'Nama dan ulasan (minimal 8 karakter) wajib diisi.',
        });
      }

      const review = await addReviewPublic({
        customerName: customerName.trim().slice(0, 80),
        customerRole: typeof customerRole === 'string' ? customerRole.trim().slice(0, 80) : 'Pelanggan Kebun',
        rating: Number(rating) || 5,
        comment: comment.trim().slice(0, 500),
        productName: typeof productName === 'string' ? productName.trim().slice(0, 100) : 'Hasil Panen Kebun',
      });

      res.status(201).json({ review });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Gagal menyimpan ulasan.' });
    }
  });

  // Current Authenticated User Profile
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.get('/api/my-orders', requireAuth, async (req: AuthRequest, res) => {
    try {
      const myOrders = await getUserOrders(req.authUser!.dbUserId);
      res.json({ orders: myOrders });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Admin Overview & Real-time Analytics
  app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
    try {
      const overview = await getAdminOverviewData();
      res.json(overview);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Admin Order Status Update
  app.patch('/api/admin/orders/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const orderId = Number(req.params.id);
      const { orderStatus, paymentStatus } = req.body || {};
      if (!Number.isInteger(orderId) || !orderStatus || !paymentStatus) {
        return res.status(400).json({ error: 'Parameter status pesanan tidak lengkap.' });
      }
      const updated = await updateOrderStatusAdmin(
        orderId,
        String(orderStatus),
        String(paymentStatus),
        req.authUser!.email,
        req.authUser!.role
      );
      broadcastEvent('order_updated', {
        orderCode: updated.orderCode,
        orderStatus: updated.orderStatus,
        paymentStatus: updated.paymentStatus,
      });
      res.json({ order: updated });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  // Admin Products CRUD
  app.post('/api/admin/products', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const body = req.body || {};
      if (!body.name || !body.sku || !body.category || !body.unit || Number(body.price) <= 0) {
        return res.status(400).json({ error: 'Data produk (SKU, nama, kategori, satuan, harga) wajib diisi.' });
      }
      const imageUrl = isSafeImageUrl(String(body.imageUrl || ''))
        ? String(body.imageUrl)
        : '/src/assets/images/product_pisang_manggungjaya_1796636749397.jpg';

      const product = await upsertProductAdmin(
        {
          id: body.id ? Number(body.id) : undefined,
          sku: String(body.sku).trim(),
          name: String(body.name).trim(),
          category: String(body.category).trim(),
          variety: String(body.variety || body.category).trim(),
          unit: String(body.unit).trim(),
          price: Math.floor(Number(body.price)),
          stock: Math.max(0, Math.floor(Number(body.stock || 0))),
          minStockAlert: Math.max(1, Math.floor(Number(body.minStockAlert || 10))),
          harvestSchedule: String(body.harvestSchedule || 'Panen Pagi · 06:00 WIB').trim(),
          imageUrl,
          description: String(body.description || '').trim(),
          isAvailable: Boolean(body.isAvailable ?? Number(body.stock) > 0),
        },
        req.authUser!.email,
        req.authUser!.role
      );

      broadcastEvent('inventory_updated', { sku: product.sku, stock: product.stock });
      res.json({ product });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.delete('/api/admin/products/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const deleted = await deleteProductAdmin(
        Number(req.params.id),
        req.authUser!.email,
        req.authUser!.role
      );
      broadcastEvent('inventory_updated', { sku: deleted.sku, deleted: true });
      res.json({ deleted });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  // Real-Time External & Admin Inventory API Sync
  app.post('/api/inventory/sync', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const syncKey = req.headers['x-inventory-sync-key'];
      const configuredKey = process.env.INVENTORY_SYNC_API_KEY;
      const isAuthorizedViaKey =
        Boolean(configuredKey) && typeof syncKey === 'string' && syncKey === configuredKey;
      const isAuthorizedViaUser =
        req.authUser && (req.authUser.role === 'owner' || req.authUser.role === 'staff');

      if (!isAuthorizedViaKey && !isAuthorizedViaUser) {
        return res.status(401).json({
          error: 'Autentikasi admin atau X-Inventory-Sync-Key yang valid diperlukan untuk sinkronisasi inventaris.',
        });
      }

      const { items } = req.body || {};
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Array items [{ sku, stock, price? }] wajib diisi.' });
      }

      const normalized = items.map((item: any) => ({
        sku: String(item.sku || '').trim(),
        stock: Number(item.stock ?? 0),
        price: item.price !== undefined ? Number(item.price) : undefined,
      }));

      const updated = await syncInventoryBySku(
        normalized,
        req.authUser?.email || 'erp-inventory-api',
        req.authUser?.role || 'system'
      );

      broadcastEvent('inventory_updated', { count: updated.length, source: 'api_sync' });
      res.json({ syncedCount: updated.length, products: updated });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  // Gallery CRUD & Google Sheets Media Sync
  app.post('/api/admin/gallery', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const { title, caption, category, imageUrl, harvestDate, sheetRowId, source } = req.body || {};
      if (!title || !imageUrl || !isSafeImageUrl(String(imageUrl))) {
        return res.status(400).json({ error: 'Judul dan URL foto yang valid (https:// atau aset kebun) wajib diisi.' });
      }
      const photo = await addGalleryPhotoAdmin(
        {
          title: String(title).trim(),
          caption: String(caption || '').trim(),
          category: String(category || 'Panen Harian').trim(),
          imageUrl: String(imageUrl).trim(),
          harvestDate: String(harvestDate || new Date().toISOString().slice(0, 10)),
          sheetRowId: String(sheetRowId || ''),
          source: String(source || 'farm_studio'),
        },
        req.authUser!.email,
        req.authUser!.role
      );
      res.status(201).json({ photo });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.post('/api/admin/gallery/sync-sheets', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const { rows } = req.body || {};
      if (!Array.isArray(rows)) {
        return res.status(400).json({ error: 'Data baris Google Sheets tidak valid.' });
      }
      const validRows = rows
        .filter((r: any) => r.title && r.imageUrl && isSafeImageUrl(String(r.imageUrl)))
        .map((r: any, idx: number) => ({
          harvestDate: String(r.harvestDate || new Date().toISOString().slice(0, 10)),
          title: String(r.title).trim(),
          category: String(r.category || 'Panen Harian').trim(),
          imageUrl: String(r.imageUrl).trim(),
          caption: String(r.caption || '').trim(),
          sheetRowId: String(r.sheetRowId || `SHEET-ROW-${idx + 2}`),
        }));

      const synced = await syncGalleryFromSheetsAdmin(
        validRows,
        req.authUser!.email,
        req.authUser!.role
      );
      res.json({ synced });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.delete('/api/admin/gallery/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const deleted = await deleteGalleryPhotoAdmin(
        Number(req.params.id),
        req.authUser!.email,
        req.authUser!.role
      );
      res.json({ deleted });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  // Notifications & Email Log
  app.post('/api/admin/notifications/mark-read', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      await markNotificationsReadAdmin(req.authUser!.email, req.authUser!.role);
      res.json({ ok: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post('/api/admin/notifications/log-email', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const { orderCode, recipient, subject, status } = req.body || {};
      const notif = await logEmailDispatchAdmin(
        String(orderCode || ''),
        String(recipient || ''),
        String(subject || 'Notifikasi Kebun ManggungJaya'),
        String(status || 'sent'),
        req.authUser!.email,
        req.authUser!.role
      );
      res.json({ notification: notif });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  // Site Settings & Theme Customization
  app.patch('/api/admin/settings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const allowedKeys = [
        'farmName',
        'tagline',
        'primaryColor',
        'accentColor',
        'whatsappNumber',
        'adminEmail',
        'addressText',
        'spreadsheetId',
        'sheetTabName',
        'monthlyPdfAutoExport',
        'lastMonthlyExport',
        'paymentGatewayProvider',
      ] as const;

      const patch: Record<string, any> = {};
      for (const k of allowedKeys) {
        if (req.body && req.body[k] !== undefined) {
          patch[k] = req.body[k];
        }
      }

      const updated = await updateSiteSettingsAdmin(
        patch,
        req.authUser!.email,
        req.authUser!.role
      );
      broadcastEvent('settings_updated', { farmName: updated.farmName });
      res.json({ settings: updated });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  // User Role Management (Owner Only)
  app.patch('/api/admin/users/:id/role', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const targetId = Number(req.params.id);
      const { role, isActive } = req.body || {};
      if (!['owner', 'staff', 'customer'].includes(String(role))) {
        return res.status(400).json({ error: 'Peran harus owner, staff, atau customer.' });
      }
      const updated = await updateUserRoleAdmin(
        targetId,
        String(role),
        Boolean(isActive ?? true),
        req.authUser!.email,
        req.authUser!.role
      );
      res.json({ user: updated });
    } catch (error: any) {
      res.status(403).json({ error: error.message });
    }
  });

  // Ensure unmatched /api/* routes and Express errors always return JSON (never HTML/plain text)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api')) {
      const status = Number(err?.status || err?.statusCode) || 500;
      return res.status(status).json({ error: err?.message || 'Terjadi kesalahan internal server.' });
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    // Serve a self-destructing SW at /dev-sw.js so any browser with a lingering
    // dev SW from earlier sessions cleanly unregisters it and clears stale caches.
    app.get('/dev-sw.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.send(
        `self.addEventListener('install',()=>self.skipWaiting());` +
          `self.addEventListener('activate',(e)=>e.waitUntil((async()=>{` +
          `const k=await caches.keys();await Promise.all(k.map((n)=>caches.delete(n)));` +
          `await self.registration.unregister();` +
          `const c=await self.clients.matchAll({type:'window'});` +
          `for(const w of c){w.navigate(w.url);}` +
          `})()));`
      );
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      plugins: [
        {
          name: 'disable-vite-hmr-websocket-client',
          enforce: 'post',
          transform(code, id) {
            if (id.endsWith('dist/client/client.mjs')) {
              return code.replace(
                /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);(?=\s*let willUnload)/,
                'const transport = normalizeModuleRunnerTransport({ connect() {}, disconnect() {}, send() {} });'
              );
            }
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

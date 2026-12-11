import { asc, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  galleryPhotos,
  notifications,
  orderItems,
  orders,
  products,
  reviews,
  siteSettings,
  users,
} from './schema.ts';
import { decryptField, encryptField, maskPhone } from '../lib/crypto.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  try {
    const existingSettings = await db.select().from(siteSettings).limit(1);
    if (existingSettings.length === 0) {
      await db.insert(siteSettings).values({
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
      });
    }

    const existingProducts = await db.select().from(products).limit(1);
    if (existingProducts.length === 0) {
      const insertedProducts = await db
        .insert(products)
        .values([
          {
            sku: 'KMJ-PSG-01',
            name: 'Pisang Kepok Kuning Pilihan',
            category: 'Pisang',
            variety: 'Kepok Tanjung',
            unit: 'sisir',
            price: 24000,
            stock: 42,
            minStockAlert: 10,
            harvestSchedule: 'Panen Pagi · 06:00 WIB',
            imageUrl: '/src/assets/images/product_pisang_manggungjaya_1796636749397.jpg',
            description: 'Pisang Kepok kuning pulen dan manis alami, dipetik saat tua optimal untuk gorengan, kolak, atau konsumsi keluarga.',
            isAvailable: true,
          },
          {
            sku: 'KMJ-PSG-02',
            name: 'Pisang Cavendish Kebun',
            category: 'Pisang',
            variety: 'Cavendish Sun',
            unit: 'kg',
            price: 19500,
            stock: 65,
            minStockAlert: 15,
            harvestSchedule: 'Panen Pagi · 06:00 WIB',
            imageUrl: '/src/assets/images/product_pisang_manggungjaya_1796636749397.jpg',
            description: 'Pisang meja berdaging lembut, kulit kuning bersih, tanpa karbit dan matang merata.',
            isAvailable: true,
          },
          {
            sku: 'KMJ-PSG-03',
            name: 'Pisang Raja Bulu Matang Pohon',
            category: 'Pisang',
            variety: 'Raja Bulu',
            unit: 'sisir',
            price: 28000,
            stock: 28,
            minStockAlert: 8,
            harvestSchedule: 'Panen 2 Hari Sekali',
            imageUrl: '/src/assets/images/product_pisang_manggungjaya_1796636749397.jpg',
            description: 'Aroma harum khas Pisang Raja Bulu ManggungJaya, cocok untuk kue tradisional dan sajian meja.',
            isAvailable: true,
          },
          {
            sku: 'KMJ-SYR-01',
            name: 'Paket Sayuran Hijau Panen Pagi',
            category: 'Sayuran',
            variety: 'Kangkung, Bayam & Sawi',
            unit: 'paket',
            price: 15000,
            stock: 54,
            minStockAlert: 12,
            harvestSchedule: 'Petik Subuh · 05:30 WIB',
            imageUrl: '/src/assets/images/product_sayuran_segar_1796636750235.jpg',
            description: 'Kombinasi 3 ikat sayuran daun segar bebas pestisida sintetis, masih berembun saat dikemas.',
            isAvailable: true,
          },
          {
            sku: 'KMJ-SYR-02',
            name: 'Kacang Panjang & Cabai Rawit',
            category: 'Sayuran',
            variety: 'Lahan Subur Cilamaya',
            unit: 'kg',
            price: 22000,
            stock: 30,
            minStockAlert: 8,
            harvestSchedule: 'Petik Subuh · 05:30 WIB',
            imageUrl: '/src/assets/images/product_sayuran_segar_1796636750235.jpg',
            description: 'Kacang panjang renyah dipadu cabai rawit merah pedas segar langsung dari bedengan kebun.',
            isAvailable: true,
          },
          {
            sku: 'KMJ-KLP-01',
            name: 'Kelapa Muda Hijau Segar',
            category: 'Kelapa',
            variety: 'Kelapa Hijau Lokal',
            unit: 'butir',
            price: 12000,
            stock: 85,
            minStockAlert: 20,
            harvestSchedule: 'Tebang Harian · 07:00 WIB',
            imageUrl: '/src/assets/images/product_kelapa_muda_1796636750023.jpg',
            description: 'Air kelapa melimpah manis alami dengan daging kelapa muda lembut, segar diminum langsung.',
            isAvailable: true,
          },
          {
            sku: 'KMJ-KLP-02',
            name: 'Kelapa Tua Kupas Santan',
            category: 'Kelapa',
            variety: 'Kelapa Dalam',
            unit: 'butir',
            price: 11000,
            stock: 110,
            minStockAlert: 25,
            harvestSchedule: 'Tebang Harian · 07:00 WIB',
            imageUrl: '/src/assets/images/product_kelapa_muda_1796636750023.jpg',
            description: 'Kelapa tua daging tebal menghasilkan santan kental gurih untuk rumah tangga, katering, dan rumah makan.',
            isAvailable: true,
          },
        ])
        .returning();

      const existingOrders = await db.select().from(orders).limit(1);
      if (existingOrders.length === 0 && insertedProducts.length >= 6) {
        const now = new Date();
        const yesterday = new Date(now.getTime() - 86400000);
        const twoDaysAgo = new Date(now.getTime() - 2 * 86400000);

        const [order1] = await db
          .insert(orders)
          .values({
            orderCode: 'KMJ-20261205-001',
            customerName: 'Warung Sunda Ibu Kokom',
            customerPhoneEnc: encryptField('081388112233'),
            customerEmail: 'warungkokom@example.com',
            deliveryAddressEnc: encryptField('Jl. Raya Cilamaya No. 18, Karawang'),
            deliveryMethod: 'Kurir Kebun',
            paymentMethod: 'QRIS Instan',
            paymentStatus: 'Lunas',
            paymentRef: 'PAY-QRIS-98412',
            orderStatus: 'Selesai',
            totalAmount: 240000,
            notes: 'Pisang kepok yang matang sedang untuk gorengan',
            createdAt: twoDaysAgo,
            updatedAt: twoDaysAgo,
          })
          .returning();

        await db.insert(orderItems).values([
          {
            orderId: order1.id,
            productId: insertedProducts[0].id,
            productName: insertedProducts[0].name,
            unit: insertedProducts[0].unit,
            quantity: 5,
            unitPrice: insertedProducts[0].price,
            subtotal: 120000,
          },
          {
            orderId: order1.id,
            productId: insertedProducts[5].id,
            productName: insertedProducts[5].name,
            unit: insertedProducts[5].unit,
            quantity: 10,
            unitPrice: insertedProducts[5].price,
            subtotal: 120000,
          },
        ]);

        const [order2] = await db
          .insert(orders)
          .values({
            orderCode: 'KMJ-20261206-002',
            customerName: "Sari's Kopi & Kitchen",
            customerPhoneEnc: encryptField('085677123456'),
            customerEmail: 'purchasing@sariskopi.id',
            deliveryAddressEnc: encryptField('Jl. Tuparev No. 42, Karawang Barat'),
            deliveryMethod: 'Kurir Kebun',
            paymentMethod: 'Transfer VA Bank',
            paymentStatus: 'Lunas',
            paymentRef: 'PAY-VA-77210',
            orderStatus: 'Selesai',
            totalAmount: 315000,
            notes: 'Pengiriman rutin pagi jam 8',
            createdAt: yesterday,
            updatedAt: yesterday,
          })
          .returning();

        await db.insert(orderItems).values([
          {
            orderId: order2.id,
            productId: insertedProducts[1].id,
            productName: insertedProducts[1].name,
            unit: insertedProducts[1].unit,
            quantity: 10,
            unitPrice: insertedProducts[1].price,
            subtotal: 195000,
          },
          {
            orderId: order2.id,
            productId: insertedProducts[3].id,
            productName: insertedProducts[3].name,
            unit: insertedProducts[3].unit,
            quantity: 8,
            unitPrice: insertedProducts[3].price,
            subtotal: 120000,
          },
        ]);

        const [order3] = await db
          .insert(orders)
          .values({
            orderCode: 'KMJ-20261207-003',
            customerName: 'Bapak Hendra Kusuma',
            customerPhoneEnc: encryptField('081299004411'),
            customerEmail: 'hendra.kusuma@example.com',
            deliveryAddressEnc: encryptField('Dusun Krajan, ManggungJaya, Cilamaya Kulon'),
            deliveryMethod: 'Ambil di Kebun',
            paymentMethod: 'QRIS Instan',
            paymentStatus: 'Lunas',
            paymentRef: 'PAY-QRIS-99104',
            orderStatus: 'Diproses',
            totalAmount: 132000,
            notes: 'Diambil sore pukul 16:00 WIB',
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        await db.insert(orderItems).values([
          {
            orderId: order3.id,
            productId: insertedProducts[6].id,
            productName: insertedProducts[6].name,
            unit: insertedProducts[6].unit,
            quantity: 12,
            unitPrice: insertedProducts[6].price,
            subtotal: 132000,
          },
        ]);
      }
    }

    const existingGallery = await db.select().from(galleryPhotos);
    const starterGalleryItems = [
      {
        title: 'Sortir Panen Pagi Pisang & Sayuran',
        caption: 'Hasil petik subuh pukul 06:00 WIB di saung sortir Kebun ManggungJaya sebelum dikirim ke pelanggan.',
        category: 'Panen Harian',
        imageUrl: '/src/assets/images/gallery_panen_pagi_1796636749499.jpg',
        harvestDate: '2026-12-07',
        sheetRowId: 'ROW-1',
        source: 'farm_studio',
      },
      {
        title: 'Hamparan Kebun ManggungJaya Pagi Hari',
        caption: 'Blok tanaman pisang, bedengan sayuran organik, dan barisan pohon kelapa di Desa ManggungJaya, Cilamaya Kulon.',
        category: 'Lahan Kebun',
        imageUrl: '/src/assets/images/hero_kebun_manggungjaya_1796636748803.jpg',
        harvestDate: '2026-12-07',
        sheetRowId: 'ROW-2',
        source: 'farm_studio',
      },
      {
        title: 'Pisang Kepok & Cavendish Grade A',
        caption: 'Matang pohon tanpa karbit, kulit mulus dan manis alami siap kemas.',
        category: 'Pisang',
        imageUrl: '/src/assets/images/product_pisang_manggungjaya_1796636749397.jpg',
        harvestDate: '2026-12-06',
        sheetRowId: 'ROW-3',
        source: 'farm_studio',
      },
      {
        title: 'Sayuran Hijau Segar Berembun Pagi',
        caption: 'Kangkung, bayam hijau, dan sawi caisim dipetik sebelum matahari terik agar daun tetap renyah dan bebas layu.',
        category: 'Sayuran',
        imageUrl: '/src/assets/images/product_sayuran_segar_1796636750235.jpg',
        harvestDate: '2026-12-07',
        sheetRowId: 'ROW-5',
        source: 'farm_studio',
      },
      {
        title: 'Kelapa Muda Hijau Embun Pagi',
        caption: 'Ditebang langsung sesuai permintaan hari ini agar kesegaran air kelapa tetap terjaga.',
        category: 'Kelapa',
        imageUrl: '/src/assets/images/product_kelapa_muda_1796636750023.jpg',
        harvestDate: '2026-12-06',
        sheetRowId: 'ROW-4',
        source: 'farm_studio',
      },
    ];

    if (existingGallery.length === 0) {
      await db.insert(galleryPhotos).values(starterGalleryItems);
    } else if (
      !existingGallery.some((g) => g.sheetRowId === 'ROW-5' || g.category === 'Sayuran')
    ) {
      const sayuranStarter = starterGalleryItems.find((item) => item.sheetRowId === 'ROW-5');
      if (sayuranStarter) {
        await db.insert(galleryPhotos).values(sayuranStarter);
      }
    }

    const existingReviews = await db.select().from(reviews).limit(1);
    if (existingReviews.length === 0) {
      await db.insert(reviews).values([
        {
          customerName: 'Sari Dewi',
          customerRole: "Pemilik Sari's Kopi & Kitchen",
          rating: 5,
          comment: 'Pasokan pisang Cavendish dan sayuran hijau dari Kebun ManggungJaya selalu datang sebelum kafe buka. Kesegarannya konsisten dan tidak pernah layu.',
          productName: 'Pisang Cavendish Kebun',
          avatarUrl: '/src/assets/images/avatar_pelanggan_review_1796636750409.jpg',
        },
        {
          customerName: 'Ibu Kokom Komariah',
          customerRole: 'Pemilik Warung Sunda Cilamaya',
          rating: 5,
          comment: 'Pisang Kepok Kuning dan kelapa santannya sangat bagus untuk stok harian warung kami. Harganya lebih hemat langsung dari kebun dan pesan via WhatsApp cepat direspons.',
          productName: 'Pisang Kepok Kuning Pilihan',
          avatarUrl: '',
        },
        {
          customerName: 'Hendra Kusuma',
          customerRole: 'Katering Keluarga Karawang',
          rating: 5,
          comment: 'Kelapa mudanya manis dan penuh air. Pembayaran QRIS langsung terkonfirmasi otomatis, staf kebun juga sigap menyiapkan pesanan untuk diambil sore.',
          productName: 'Kelapa Muda Hijau Segar',
          avatarUrl: '',
        },
      ]);
    }

    const existingNotifs = await db.select().from(notifications).limit(1);
    if (existingNotifs.length === 0) {
      await db.insert(notifications).values([
        {
          type: 'order_new',
          channel: 'push',
          recipient: 'Staf Kebun ManggungJaya',
          title: 'Pesanan Baru KMJ-20261207-003',
          message: 'Bapak Hendra Kusuma memesan 12 butir Kelapa Tua Kupas Santan (Rp 132.000) · Lunas via QRIS Instan.',
          deliveryStatus: 'sent',
          orderCode: 'KMJ-20261207-003',
          isRead: false,
        },
      ]);
    }

    const existingLogs = await db.select().from(auditLogs).limit(1);
    if (existingLogs.length === 0) {
      await db.insert(auditLogs).values([
        {
          actorEmail: 'asepsulistiyono1@gmail.com',
          actorRole: 'owner',
          action: 'INIT_SYSTEM',
          entityType: 'database',
          entityId: 'postgresql',
          details: 'Inisialisasi katalog panen, enkripsi AES-256-GCM, dan pengaturan Kebun ManggungJaya.',
        },
      ]);
    }
  } catch (error) {
    console.error('Database seed failed:', error);
    throw new Error('Gagal menginisialisasi data kebun.', { cause: error });
  }
}

export async function getOrCreateUser(uid: string, email: string, displayName: string) {
  try {
    await ensureSeeded();
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const updated = await db
        .update(users)
        .set({ email, displayName, lastLoginAt: new Date() })
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    const owners = await db.select().from(users).where(eq(users.role, 'owner')).limit(1);
    const isPrimaryOwner =
      email.toLowerCase() === 'asepsulistiyono1@gmail.com' || owners.length === 0;

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        role: isPrimaryOwner ? 'owner' : 'customer',
        isActive: true,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName, lastLoginAt: new Date() },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('getOrCreateUser failed:', error);
    throw new Error('Gagal memuat profil pengguna.', { cause: error });
  }
}

export async function getStorefrontData() {
  try {
    await ensureSeeded();
    const [settingsRows, productRows, galleryRows, reviewRows] = await Promise.all([
      db.select().from(siteSettings).limit(1),
      db.select().from(products).orderBy(asc(products.id)),
      db.select().from(galleryPhotos).orderBy(desc(galleryPhotos.id)),
      db.select().from(reviews).orderBy(desc(reviews.id)),
    ]);

    return {
      settings: settingsRows[0],
      products: productRows,
      gallery: galleryRows,
      reviews: reviewRows,
    };
  } catch (error) {
    console.error('getStorefrontData failed:', error);
    throw new Error('Gagal memuat data etalase kebun.', { cause: error });
  }
}

export interface CreateOrderInput {
  userId?: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  deliveryAddress: string;
  deliveryMethod: string;
  paymentMethod: string;
  notes: string;
  items: { productId: number; quantity: number }[];
}

export async function createOrderTransaction(input: CreateOrderInput) {
  try {
    await ensureSeeded();
    return await db.transaction(async (tx) => {
      let totalAmount = 0;
      const lineItems: {
        productId: number;
        productName: string;
        unit: string;
        quantity: number;
        unitPrice: number;
        subtotal: number;
        remainingStock: number;
        minStockAlert: number;
      }[] = [];

      for (const reqItem of input.items) {
        const found = await tx
          .select()
          .from(products)
          .where(eq(products.id, reqItem.productId))
          .limit(1);

        if (found.length === 0) {
          throw new Error(`Produk dengan ID ${reqItem.productId} tidak ditemukan.`);
        }
        const prod = found[0];
        if (!prod.isAvailable || prod.stock < reqItem.quantity) {
          throw new Error(`Stok ${prod.name} tidak mencukupi (tersisa ${prod.stock} ${prod.unit}).`);
        }

        const newStock = prod.stock - reqItem.quantity;
        await tx
          .update(products)
          .set({
            stock: newStock,
            isAvailable: newStock > 0,
            updatedAt: new Date(),
          })
          .where(eq(products.id, prod.id));

        const subtotal = prod.price * reqItem.quantity;
        totalAmount += subtotal;
        lineItems.push({
          productId: prod.id,
          productName: prod.name,
          unit: prod.unit,
          quantity: reqItem.quantity,
          unitPrice: prod.price,
          subtotal,
          remainingStock: newStock,
          minStockAlert: prod.minStockAlert,
        });
      }

      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
      const suffix = String(Math.floor(100 + Math.random() * 900));
      const orderCode = `KMJ-${dateStr}-${suffix}`;
      const isInstantGateway = input.paymentMethod !== 'COD (Bayar di Tempat)';
      const paymentRef = isInstantGateway
        ? `PG-${dateStr}-${Math.floor(10000 + Math.random() * 90000)}`
        : `COD-${dateStr}-${suffix}`;

      const [createdOrder] = await tx
        .insert(orders)
        .values({
          orderCode,
          userId: input.userId ?? null,
          customerName: input.customerName,
          customerPhoneEnc: encryptField(input.customerPhone),
          customerEmail: input.customerEmail,
          deliveryAddressEnc: encryptField(input.deliveryAddress),
          deliveryMethod: input.deliveryMethod,
          paymentMethod: input.paymentMethod,
          paymentStatus: 'Menunggu Pembayaran',
          paymentRef,
          orderStatus: 'Baru',
          totalAmount,
          notes: input.notes,
        })
        .returning();

      for (const item of lineItems) {
        await tx.insert(orderItems).values({
          orderId: createdOrder.id,
          productId: item.productId,
          productName: item.productName,
          unit: item.unit,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          subtotal: item.subtotal,
        });

        if (item.remainingStock <= item.minStockAlert) {
          await tx.insert(notifications).values({
            type: 'low_stock',
            channel: 'push',
            recipient: 'Admin Kebun',
            title: `Stok Menipis: ${item.productName}`,
            message: `Tersisa ${item.remainingStock} ${item.unit} setelah pesanan ${orderCode}.`,
            deliveryStatus: 'sent',
            orderCode,
            isRead: false,
          });
        }
      }

      const settingsRows = await tx.select().from(siteSettings).limit(1);
      const settings = settingsRows[0];

      await tx.insert(notifications).values([
        {
          type: 'order_new',
          channel: 'push',
          recipient: 'Staf Kebun ManggungJaya',
          title: `Pesanan Baru ${orderCode}`,
          message: `${input.customerName} memesan ${lineItems.length} jenis produk senilai Rp ${totalAmount.toLocaleString('id-ID')} via ${input.paymentMethod}.`,
          deliveryStatus: 'sent',
          orderCode,
          isRead: false,
        },
        {
          type: 'order_new',
          channel: 'whatsapp',
          recipient: settings?.whatsappNumber || '6281234567890',
          title: `Notifikasi WhatsApp Admin (${orderCode})`,
          message: `Pesanan baru dari ${input.customerName} (${maskPhone(input.customerPhone)}) total Rp ${totalAmount.toLocaleString('id-ID')}.`,
          deliveryStatus: 'queued',
          orderCode,
          isRead: false,
        },
        {
          type: 'order_new',
          channel: 'email',
          recipient: input.customerEmail || settings?.adminEmail || 'asepsulistiyono1@gmail.com',
          title: `Konfirmasi Pesanan ${orderCode}`,
          message: `Pesanan Anda tercatat di Kebun ManggungJaya (${input.paymentMethod}).`,
          deliveryStatus: input.customerEmail ? 'pending_oauth' : 'queued',
          orderCode,
          isRead: false,
        },
      ]);

      await tx.insert(auditLogs).values({
        actorEmail: input.customerEmail || input.customerName,
        actorRole: 'customer',
        action: 'CREATE_ORDER',
        entityType: 'order',
        entityId: orderCode,
        details: `Pesanan dibuat (${input.paymentMethod}, ${input.deliveryMethod}) total Rp ${totalAmount.toLocaleString('id-ID')}. Data kontak dienkripsi AES-256-GCM.`,
      });

      return {
        order: {
          ...createdOrder,
          customerPhone: input.customerPhone,
          deliveryAddress: input.deliveryAddress,
        },
        items: lineItems,
        settings,
      };
    });
  } catch (error: any) {
    console.error('createOrderTransaction failed:', error);
    if (error?.message && (error.message.includes('Stok') || error.message.includes('Produk'))) {
      throw error;
    }
    throw new Error('Gagal memproses pesanan ke database.', { cause: error });
  }
}

export async function confirmOrderPayment(orderCode: string, paymentRef: string) {
  try {
    const found = await db
      .select()
      .from(orders)
      .where(eq(orders.orderCode, orderCode))
      .limit(1);

    if (found.length === 0) {
      throw new Error('Kode pesanan tidak ditemukan.');
    }

    const existing = found[0];
    if (existing.paymentRef && paymentRef && existing.paymentRef !== paymentRef) {
      throw new Error('Referensi pembayaran tidak cocok.');
    }

    const [updated] = await db
      .update(orders)
      .set({
        paymentStatus: 'Lunas',
        orderStatus: existing.orderStatus === 'Baru' ? 'Diproses' : existing.orderStatus,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, existing.id))
      .returning();

    await db.insert(notifications).values({
      type: 'order_update',
      channel: 'push',
      recipient: 'Staf Kebun ManggungJaya',
      title: `Pembayaran Instan Lunas: ${orderCode}`,
      message: `Pembayaran ${existing.paymentMethod} sebesar Rp ${existing.totalAmount.toLocaleString('id-ID')} telah dikonfirmasi.`,
      deliveryStatus: 'sent',
      orderCode,
      isRead: false,
    });

    await db.insert(auditLogs).values({
      actorEmail: 'payment-gateway-webhook',
      actorRole: 'system',
      action: 'PAYMENT_CONFIRMED',
      entityType: 'order',
      entityId: orderCode,
      details: `Pembayaran ${existing.paymentMethod} (${existing.paymentRef}) terkonfirmasi lunas.`,
    });

    return updated;
  } catch (error: any) {
    console.error('confirmOrderPayment failed:', error);
    if (error?.message?.includes('tidak')) throw error;
    throw new Error('Gagal mengonfirmasi pembayaran.', { cause: error });
  }
}

export async function getUserOrders(dbUserId: number) {
  try {
    const userOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, dbUserId))
      .orderBy(desc(orders.createdAt));

    const allItems = await db.select().from(orderItems);
    return userOrders.map((o) => ({
      ...o,
      customerPhone: decryptField(o.customerPhoneEnc),
      deliveryAddress: decryptField(o.deliveryAddressEnc),
      items: allItems.filter((i) => i.orderId === o.id),
    }));
  } catch (error) {
    console.error('getUserOrders failed:', error);
    throw new Error('Gagal memuat riwayat pesanan.', { cause: error });
  }
}

export async function getAdminOverviewData() {
  try {
    await ensureSeeded();
    const [
      settingsRows,
      productRows,
      orderRows,
      itemRows,
      galleryRows,
      reviewRows,
      notifRows,
      auditRows,
      userRows,
    ] = await Promise.all([
      db.select().from(siteSettings).limit(1),
      db.select().from(products).orderBy(asc(products.id)),
      db.select().from(orders).orderBy(desc(orders.createdAt)),
      db.select().from(orderItems),
      db.select().from(galleryPhotos).orderBy(desc(galleryPhotos.id)),
      db.select().from(reviews).orderBy(desc(reviews.id)),
      db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(50),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(80),
      db.select().from(users).orderBy(desc(users.createdAt)),
    ]);

    const enrichedOrders = orderRows.map((o) => ({
      id: o.id,
      orderCode: o.orderCode,
      customerName: o.customerName,
      customerPhone: decryptField(o.customerPhoneEnc),
      customerEmail: o.customerEmail,
      deliveryAddress: decryptField(o.deliveryAddressEnc),
      deliveryMethod: o.deliveryMethod,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      paymentRef: o.paymentRef,
      orderStatus: o.orderStatus,
      totalAmount: o.totalAmount,
      notes: o.notes,
      createdAt: o.createdAt,
      updatedAt: o.updatedAt,
      items: itemRows.filter((i) => i.orderId === o.id),
    }));

    return {
      settings: settingsRows[0],
      products: productRows,
      orders: enrichedOrders,
      gallery: galleryRows,
      reviews: reviewRows,
      notifications: notifRows,
      auditLogs: auditRows,
      users: userRows,
    };
  } catch (error) {
    console.error('getAdminOverviewData failed:', error);
    throw new Error('Gagal memuat data dashboard admin.', { cause: error });
  }
}

export async function updateOrderStatusAdmin(
  orderId: number,
  orderStatus: string,
  paymentStatus: string,
  actorEmail: string,
  actorRole: string
) {
  try {
    const [updated] = await db
      .update(orders)
      .set({ orderStatus, paymentStatus, updatedAt: new Date() })
      .where(eq(orders.id, orderId))
      .returning();

    if (!updated) {
      throw new Error('Pesanan tidak ditemukan.');
    }

    await db.insert(notifications).values([
      {
        type: 'order_update',
        channel: 'whatsapp',
        recipient: decryptField(updated.customerPhoneEnc),
        title: `Update Pesanan ${updated.orderCode}`,
        message: `Status pesanan Anda kini: ${orderStatus} (Pembayaran: ${paymentStatus}).`,
        deliveryStatus: 'queued',
        orderCode: updated.orderCode,
        isRead: false,
      },
      {
        type: 'order_update',
        channel: 'email',
        recipient: updated.customerEmail || actorEmail,
        title: `Update Pesanan ${updated.orderCode}: ${orderStatus}`,
        message: `Pesanan ${updated.orderCode} diperbarui ke status ${orderStatus}.`,
        deliveryStatus: updated.customerEmail ? 'pending_oauth' : 'queued',
        orderCode: updated.orderCode,
        isRead: false,
      },
    ]);

    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action: 'UPDATE_ORDER_STATUS',
      entityType: 'order',
      entityId: updated.orderCode,
      details: `Mengubah status pesanan ke "${orderStatus}" dan pembayaran ke "${paymentStatus}".`,
    });

    return {
      ...updated,
      customerPhone: decryptField(updated.customerPhoneEnc),
      deliveryAddress: decryptField(updated.deliveryAddressEnc),
    };
  } catch (error: any) {
    console.error('updateOrderStatusAdmin failed:', error);
    if (error?.message === 'Pesanan tidak ditemukan.') throw error;
    throw new Error('Gagal memperbarui status pesanan.', { cause: error });
  }
}

export async function upsertProductAdmin(
  data: {
    id?: number;
    sku: string;
    name: string;
    category: string;
    variety: string;
    unit: string;
    price: number;
    stock: number;
    minStockAlert: number;
    harvestSchedule: string;
    imageUrl: string;
    description: string;
    isAvailable: boolean;
  },
  actorEmail: string,
  actorRole: string
) {
  try {
    if (data.id) {
      const [updated] = await db
        .update(products)
        .set({
          sku: data.sku,
          name: data.name,
          category: data.category,
          variety: data.variety,
          unit: data.unit,
          price: data.price,
          stock: data.stock,
          minStockAlert: data.minStockAlert,
          harvestSchedule: data.harvestSchedule,
          imageUrl: data.imageUrl,
          description: data.description,
          isAvailable: data.isAvailable,
          updatedAt: new Date(),
        })
        .where(eq(products.id, data.id))
        .returning();

      await db.insert(auditLogs).values({
        actorEmail,
        actorRole,
        action: 'UPDATE_PRODUCT',
        entityType: 'product',
        entityId: data.sku,
        details: `Memperbarui ${data.name} (Harga Rp ${data.price.toLocaleString('id-ID')}, Stok ${data.stock} ${data.unit}).`,
      });
      return updated;
    }

    const [created] = await db
      .insert(products)
      .values({
        sku: data.sku,
        name: data.name,
        category: data.category,
        variety: data.variety,
        unit: data.unit,
        price: data.price,
        stock: data.stock,
        minStockAlert: data.minStockAlert,
        harvestSchedule: data.harvestSchedule,
        imageUrl: data.imageUrl,
        description: data.description,
        isAvailable: data.isAvailable,
      })
      .returning();

    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action: 'CREATE_PRODUCT',
      entityType: 'product',
      entityId: data.sku,
      details: `Menambahkan varietas baru ${data.name} (Stok ${data.stock} ${data.unit}).`,
    });
    return created;
  } catch (error) {
    console.error('upsertProductAdmin failed:', error);
    throw new Error('Gagal menyimpan data produk.', { cause: error });
  }
}

export async function deleteProductAdmin(id: number, actorEmail: string, actorRole: string) {
  try {
    const [deleted] = await db.delete(products).where(eq(products.id, id)).returning();
    if (!deleted) throw new Error('Produk tidak ditemukan.');
    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action: 'DELETE_PRODUCT',
      entityType: 'product',
      entityId: deleted.sku,
      details: `Menghapus produk ${deleted.name}.`,
    });
    return deleted;
  } catch (error) {
    console.error('deleteProductAdmin failed:', error);
    throw new Error('Gagal menghapus produk (kemungkinan terhubung dengan riwayat pesanan).', {
      cause: error,
    });
  }
}

export async function syncInventoryBySku(
  updates: { sku: string; stock: number; price?: number }[],
  actorEmail: string,
  actorRole: string
) {
  try {
    const updatedItems = [];
    for (const u of updates) {
      const found = await db.select().from(products).where(eq(products.sku, u.sku)).limit(1);
      if (found.length > 0) {
        const [updated] = await db
          .update(products)
          .set({
            stock: Math.max(0, Math.floor(u.stock)),
            price: u.price !== undefined ? Math.max(0, Math.floor(u.price)) : found[0].price,
            isAvailable: Math.floor(u.stock) > 0,
            updatedAt: new Date(),
          })
          .where(eq(products.id, found[0].id))
          .returning();
        updatedItems.push(updated);
      }
    }

    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action: 'INVENTORY_API_SYNC',
      entityType: 'inventory',
      entityId: `${updatedItems.length}_SKUS`,
      details: `Sinkronisasi inventaris real-time memperbarui ${updatedItems.length} SKU produk.`,
    });

    return updatedItems;
  } catch (error) {
    console.error('syncInventoryBySku failed:', error);
    throw new Error('Gagal menyinkronkan inventaris.', { cause: error });
  }
}

export async function addGalleryPhotoAdmin(
  photo: {
    title: string;
    caption: string;
    category: string;
    imageUrl: string;
    harvestDate: string;
    sheetRowId?: string;
    source?: string;
  },
  actorEmail: string,
  actorRole: string
) {
  try {
    const [inserted] = await db
      .insert(galleryPhotos)
      .values({
        title: photo.title,
        caption: photo.caption,
        category: photo.category,
        imageUrl: photo.imageUrl,
        harvestDate: photo.harvestDate,
        sheetRowId: photo.sheetRowId || '',
        source: photo.source || 'farm_studio',
      })
      .returning();

    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action: 'ADD_GALLERY_PHOTO',
      entityType: 'gallery',
      entityId: String(inserted.id),
      details: `Menambahkan foto galeri "${photo.title}" (${photo.source || 'farm_studio'}).`,
    });

    return inserted;
  } catch (error) {
    console.error('addGalleryPhotoAdmin failed:', error);
    throw new Error('Gagal menambahkan foto galeri.', { cause: error });
  }
}

export async function syncGalleryFromSheetsAdmin(
  rows: {
    harvestDate: string;
    title: string;
    category: string;
    imageUrl: string;
    caption: string;
    sheetRowId: string;
  }[],
  actorEmail: string,
  actorRole: string
) {
  try {
    const insertedList = [];
    for (const r of rows) {
      const existing = await db
        .select()
        .from(galleryPhotos)
        .where(eq(galleryPhotos.sheetRowId, r.sheetRowId))
        .limit(1);

      if (existing.length === 0) {
        const [ins] = await db
          .insert(galleryPhotos)
          .values({
            title: r.title,
            caption: r.caption,
            category: r.category,
            imageUrl: r.imageUrl,
            harvestDate: r.harvestDate,
            sheetRowId: r.sheetRowId,
            source: 'google_sheets',
          })
          .returning();
        insertedList.push(ins);
      } else {
        const [upd] = await db
          .update(galleryPhotos)
          .set({
            title: r.title,
            caption: r.caption,
            category: r.category,
            imageUrl: r.imageUrl,
            harvestDate: r.harvestDate,
            source: 'google_sheets',
          })
          .where(eq(galleryPhotos.id, existing[0].id))
          .returning();
        insertedList.push(upd);
      }
    }

    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action: 'SYNC_GOOGLE_SHEETS_MEDIA',
      entityType: 'gallery',
      entityId: `${rows.length}_ROWS`,
      details: `Menyinkronkan ${rows.length} baris media foto panen dari Google Sheets.`,
    });

    return insertedList;
  } catch (error) {
    console.error('syncGalleryFromSheetsAdmin failed:', error);
    throw new Error('Gagal menyinkronkan galeri dari Google Sheets.', { cause: error });
  }
}

export async function deleteGalleryPhotoAdmin(id: number, actorEmail: string, actorRole: string) {
  try {
    const [deleted] = await db.delete(galleryPhotos).where(eq(galleryPhotos.id, id)).returning();
    if (!deleted) throw new Error('Foto tidak ditemukan.');
    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action: 'DELETE_GALLERY_PHOTO',
      entityType: 'gallery',
      entityId: String(id),
      details: `Menghapus foto galeri "${deleted.title}".`,
    });
    return deleted;
  } catch (error) {
    console.error('deleteGalleryPhotoAdmin failed:', error);
    throw new Error('Gagal menghapus foto galeri.', { cause: error });
  }
}

export async function addReviewPublic(input: {
  customerName: string;
  customerRole: string;
  rating: number;
  comment: string;
  productName: string;
}) {
  try {
    const [inserted] = await db
      .insert(reviews)
      .values({
        customerName: input.customerName,
        customerRole: input.customerRole || 'Pelanggan Kebun',
        rating: Math.min(5, Math.max(1, Math.round(input.rating))),
        comment: input.comment,
        productName: input.productName || 'Hasil Panen Kebun',
        avatarUrl: '',
      })
      .returning();

    await db.insert(auditLogs).values({
      actorEmail: input.customerName,
      actorRole: 'customer',
      action: 'SUBMIT_REVIEW',
      entityType: 'review',
      entityId: String(inserted.id),
      details: `Ulasan baru ${inserted.rating}/5 untuk ${inserted.productName}.`,
    });

    return inserted;
  } catch (error) {
    console.error('addReviewPublic failed:', error);
    throw new Error('Gagal mengirim ulasan.', { cause: error });
  }
}

export async function updateSiteSettingsAdmin(
  updates: Partial<{
    farmName: string;
    tagline: string;
    primaryColor: string;
    accentColor: string;
    whatsappNumber: string;
    adminEmail: string;
    addressText: string;
    spreadsheetId: string;
    sheetTabName: string;
    monthlyPdfAutoExport: boolean;
    lastMonthlyExport: string;
    paymentGatewayProvider: string;
  }>,
  actorEmail: string,
  actorRole: string
) {
  try {
    const existing = await db.select().from(siteSettings).limit(1);
    if (existing.length === 0) {
      await ensureSeeded();
    }
    const target = (await db.select().from(siteSettings).limit(1))[0];
    const [updated] = await db
      .update(siteSettings)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(siteSettings.id, target.id))
      .returning();

    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action: 'UPDATE_SETTINGS',
      entityType: 'site_settings',
      entityId: String(target.id),
      details: `Memperbarui konfigurasi antarmuka/integrasi kebun.`,
    });

    return updated;
  } catch (error) {
    console.error('updateSiteSettingsAdmin failed:', error);
    throw new Error('Gagal menyimpan pengaturan kebun.', { cause: error });
  }
}

export async function updateUserRoleAdmin(
  targetUserId: number,
  role: string,
  isActive: boolean,
  actorEmail: string,
  actorRole: string
) {
  try {
    if (actorRole !== 'owner') {
      throw new Error('Hanya Pemilik Kebun (Owner) yang dapat mengubah peran pengguna.');
    }
    const [updated] = await db
      .update(users)
      .set({ role, isActive })
      .where(eq(users.id, targetUserId))
      .returning();

    if (!updated) throw new Error('Pengguna tidak ditemukan.');

    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action: 'UPDATE_USER_ROLE',
      entityType: 'user',
      entityId: updated.email,
      details: `Mengubah peran ${updated.email} menjadi "${role}" (aktif: ${isActive}).`,
    });

    return updated;
  } catch (error: any) {
    console.error('updateUserRoleAdmin failed:', error);
    if (error?.message?.includes('Hanya Pemilik') || error?.message?.includes('tidak ditemukan')) {
      throw error;
    }
    throw new Error('Gagal memperbarui peran pengguna.', { cause: error });
  }
}

export async function markNotificationsReadAdmin(actorEmail: string, actorRole: string) {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(sql`${notifications.isRead} = false`);

    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action: 'READ_NOTIFICATIONS',
      entityType: 'notifications',
      entityId: 'all',
      details: 'Menandai seluruh notifikasi staf sebagai telah dibaca.',
    });
  } catch (error) {
    console.error('markNotificationsReadAdmin failed:', error);
    throw new Error('Gagal memperbarui status notifikasi.', { cause: error });
  }
}

export async function logEmailDispatchAdmin(
  orderCode: string,
  recipient: string,
  subject: string,
  status: string,
  actorEmail: string,
  actorRole: string
) {
  try {
    const [inserted] = await db
      .insert(notifications)
      .values({
        type: 'order_update',
        channel: 'email',
        recipient,
        title: subject,
        message: `Email notifikasi dikirim melalui Gmail API ke ${recipient}.`,
        deliveryStatus: status,
        orderCode,
        isRead: true,
      })
      .returning();

    await db.insert(auditLogs).values({
      actorEmail,
      actorRole,
      action: 'SEND_EMAIL_NOTIFICATION',
      entityType: 'notification',
      entityId: orderCode || String(inserted.id),
      details: `Pengiriman email ke ${recipient} (${status}).`,
    });

    return inserted;
  } catch (error) {
    console.error('logEmailDispatchAdmin failed:', error);
    throw new Error('Gagal mencatat log pengiriman email.', { cause: error });
  }
}

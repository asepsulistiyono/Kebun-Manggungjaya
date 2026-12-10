import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Pengguna'),
  role: text('role').notNull().default('customer'), // 'owner' | 'staff' | 'customer'
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  sku: text('sku').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(), // 'Pisang' | 'Sayuran' | 'Kelapa'
  variety: text('variety').notNull(),
  unit: text('unit').notNull(),
  price: integer('price').notNull(), // in IDR
  stock: integer('stock').notNull().default(0),
  minStockAlert: integer('min_stock_alert').notNull().default(10),
  harvestSchedule: text('harvest_schedule').notNull().default('Panen Setiap Pagi 06:00 WIB'),
  imageUrl: text('image_url').notNull(),
  description: text('description').notNull(),
  isAvailable: boolean('is_available').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderCode: text('order_code').notNull().unique(),
  userId: integer('user_id').references(() => users.id),
  customerName: text('customer_name').notNull(),
  customerPhoneEnc: text('customer_phone_enc').notNull(),
  customerEmail: text('customer_email').notNull().default(''),
  deliveryAddressEnc: text('delivery_address_enc').notNull(),
  deliveryMethod: text('delivery_method').notNull().default('Kurir Kebun'),
  paymentMethod: text('payment_method').notNull().default('QRIS Instan'),
  paymentStatus: text('payment_status').notNull().default('Menunggu Pembayaran'),
  paymentRef: text('payment_ref').notNull().default(''),
  orderStatus: text('order_status').notNull().default('Baru'),
  totalAmount: integer('total_amount').notNull(),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  productName: text('product_name').notNull(),
  unit: text('unit').notNull(),
  quantity: integer('quantity').notNull(),
  unitPrice: integer('unit_price').notNull(),
  subtotal: integer('subtotal').notNull(),
});

export const galleryPhotos = pgTable('gallery_photos', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  caption: text('caption').notNull(),
  category: text('category').notNull(),
  imageUrl: text('image_url').notNull(),
  harvestDate: text('harvest_date').notNull(),
  sheetRowId: text('sheet_row_id').notNull().default(''),
  source: text('source').notNull().default('farm_studio'), // 'google_sheets' | 'farm_studio'
  createdAt: timestamp('created_at').defaultNow(),
});

export const reviews = pgTable('reviews', {
  id: serial('id').primaryKey(),
  customerName: text('customer_name').notNull(),
  customerRole: text('customer_role').notNull().default('Pelanggan Terverifikasi'),
  rating: integer('rating').notNull().default(5),
  comment: text('comment').notNull(),
  productName: text('product_name').notNull().default('Hasil Panen Kebun'),
  avatarUrl: text('avatar_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  type: text('type').notNull(), // 'order_new' | 'order_update' | 'low_stock' | 'monthly_report'
  channel: text('channel').notNull(), // 'push' | 'email' | 'whatsapp' | 'system'
  recipient: text('recipient').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  deliveryStatus: text('delivery_status').notNull().default('sent'),
  orderCode: text('order_code').notNull().default(''),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const siteSettings = pgTable('site_settings', {
  id: serial('id').primaryKey(),
  farmName: text('farm_name').notNull().default('Kebun ManggungJaya'),
  tagline: text('tagline').notNull().default('Hasil Panen Segar Langsung dari Desa ManggungJaya, Cilamaya Kulon'),
  primaryColor: text('primary_color').notNull().default('#1E3F20'),
  accentColor: text('accent_color').notNull().default('#D97706'),
  whatsappNumber: text('whatsapp_number').notNull().default('6281234567890'),
  adminEmail: text('admin_email').notNull().default('asepsulistiyono1@gmail.com'),
  addressText: text('address_text').notNull().default('Desa ManggungJaya, Kec. Cilamaya Kulon, Kab. Karawang, Jawa Barat 41384'),
  spreadsheetId: text('spreadsheet_id').notNull().default(''),
  sheetTabName: text('sheet_tab_name').notNull().default('GaleriPanen'),
  monthlyPdfAutoExport: boolean('monthly_pdf_auto_export').notNull().default(true),
  lastMonthlyExport: text('last_monthly_export').notNull().default(''),
  paymentGatewayProvider: text('payment_gateway_provider').notNull().default('Midtrans / Xendit QRIS & VA'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
}));

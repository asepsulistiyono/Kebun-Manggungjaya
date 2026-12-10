export interface Product {
  id: number;
  sku: string;
  name: string;
  category: 'Pisang' | 'Sayuran' | 'Kelapa' | string;
  variety: string;
  unit: string;
  price: number;
  stock: number;
  minStockAlert: number;
  harvestSchedule: string;
  imageUrl: string;
  description: string;
  isAvailable: boolean;
  updatedAt?: string;
}

export interface GalleryPhoto {
  id: number;
  title: string;
  caption: string;
  category: string;
  imageUrl: string;
  harvestDate: string;
  sheetRowId: string;
  source: string;
  createdAt?: string;
}

export interface Review {
  id: number;
  customerName: string;
  customerRole: string;
  rating: number;
  comment: string;
  productName: string;
  avatarUrl: string;
  createdAt?: string;
}

export interface SiteSettings {
  id: number;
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
  updatedAt?: string;
}

export interface OrderItem {
  id: number;
  orderId: number;
  productId: number;
  productName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface OrderRecord {
  id: number;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  deliveryAddress: string;
  deliveryMethod: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentRef: string;
  orderStatus: string;
  totalAmount: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
}

export interface NotificationRecord {
  id: number;
  type: string;
  channel: string;
  recipient: string;
  title: string;
  message: string;
  deliveryStatus: string;
  orderCode: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
}

export interface UserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: 'owner' | 'staff' | 'customer' | string;
  isActive: boolean;
  lastLoginAt: string;
  createdAt: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

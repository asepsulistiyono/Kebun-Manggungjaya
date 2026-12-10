import React, { useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Lock,
  MessageCircle,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { CartItem, OrderRecord, SiteSettings } from '../types.ts';
import { formatRupiah } from '../lib/reports.ts';
import { getFreshIdToken } from '../lib/firebase.ts';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  settings: SiteSettings;
  onUpdateQty: (productId: number, delta: number) => void;
  onRemoveItem: (productId: number) => void;
  onClearCart: () => void;
  onOrderSuccess: () => void;
}

const PAYMENT_OPTIONS = [
  {
    id: 'QRIS Instan',
    label: 'QRIS Instan (Otomatis Terkonfirmasi)',
    desc: 'Scan QR dari BCA, Mandiri, BRI, GoPay, OVO, DANA, atau ShopeePay',
  },
  {
    id: 'Transfer VA Bank',
    label: 'Virtual Account Bank (BCA / BRI / Mandiri)',
    desc: 'Verifikasi otomatis nomor Virtual Account pihak ketiga',
  },
  {
    id: 'E-Wallet (GoPay/OVO/DANA)',
    label: 'E-Wallet Instan (GoPay / OVO / DANA)',
    desc: 'Pembayaran dompet digital langsung terhubung',
  },
  {
    id: 'COD (Bayar di Tempat)',
    label: 'Bayar di Tempat (COD / Ambil di Kebun)',
    desc: 'Tunai atau transfer saat panen tiba / diambil di saung kebun',
  },
];

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  settings,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderSuccess,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState('Kurir Kebun');
  const [paymentMethod, setPaymentMethod] = useState('QRIS Instan');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [confirmingPay, setConfirmingPay] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<OrderRecord | null>(null);

  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const idToken = await getFreshIdToken();
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerEmail,
          deliveryAddress,
          deliveryMethod,
          paymentMethod,
          notes,
          items: items.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memproses pesanan.');
      }

      setCreatedOrder({
        ...data.order,
        items: data.items || [],
      });
      onClearCart();
      onOrderSuccess();
    } catch (err: any) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat mengirim pesanan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInstantPaymentConfirm = async () => {
    if (!createdOrder) return;
    setConfirmingPay(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/payments/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderCode: createdOrder.orderCode,
          paymentRef: createdOrder.paymentRef,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Konfirmasi pembayaran gagal.');
      }
      setCreatedOrder((prev) =>
        prev
          ? {
              ...prev,
              paymentStatus: data.order.paymentStatus,
              orderStatus: data.order.orderStatus,
            }
          : null
      );
      onOrderSuccess();
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengonfirmasi pembayaran.');
    } finally {
      setConfirmingPay(false);
    }
  };

  const buildWhatsAppHref = () => {
    if (!createdOrder) {
      const lines = items.map(
        (i) => `- ${i.product.name}: ${i.quantity} ${i.product.unit} (${formatRupiah(i.product.price * i.quantity)})`
      );
      const text = `Halo ${settings.farmName}, saya ingin memesan hasil panen:\n${lines.join('\n')}\nTotal: ${formatRupiah(subtotal)}`;
      return `https://wa.me/${settings.whatsappNumber}?text=${encodeURIComponent(text)}`;
    }
    const text = `Halo ${settings.farmName}, saya sudah membuat pesanan online:\nKode: ${createdOrder.orderCode}\nNama: ${createdOrder.customerName}\nPembayaran: ${createdOrder.paymentMethod} (${createdOrder.paymentStatus})\nTotal: ${formatRupiah(createdOrder.totalAmount)}\nMohon diproses ya.`;
    return `https://wa.me/${settings.whatsappNumber}?text=${encodeURIComponent(text)}`;
  };

  const resetAndClose = () => {
    setCreatedOrder(null);
    setErrorMsg(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div className="w-full max-w-lg bg-white h-full flex flex-col border-l border-stone-200 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-200">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-stone-800" />
            <h2 className="text-lg font-semibold text-stone-900">
              {createdOrder ? 'Ringkasan Pesanan & Pembayaran' : 'Keranjang Panen'}
            </h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="p-2 rounded-lg text-stone-500 hover:bg-stone-100 transition-colors"
            aria-label="Tutup keranjang"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          {createdOrder ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-5 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-stone-500">Kode Pesanan</p>
                    <p className="text-lg font-bold font-mono-tabular text-stone-900">
                      {createdOrder.orderCode}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-md ${
                      createdOrder.paymentStatus === 'Lunas'
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {createdOrder.paymentStatus}
                  </span>
                </div>

                <div className="text-xs text-stone-600 space-y-1 border-t border-stone-200 pt-3">
                  <p>
                    Metode Pembayaran: <strong className="text-stone-900">{createdOrder.paymentMethod}</strong>
                  </p>
                  <p>
                    Referensi Gateway: <span className="font-mono-tabular">{createdOrder.paymentRef}</span>
                  </p>
                  <p>
                    Total Tagihan:{' '}
                    <strong className="text-stone-900 text-sm tabular-nums">
                      {formatRupiah(createdOrder.totalAmount)}
                    </strong>
                  </p>
                </div>
              </div>

              {createdOrder.paymentMethod !== 'COD (Bayar di Tempat)' &&
                createdOrder.paymentStatus !== 'Lunas' && (
                  <div className="rounded-xl border border-stone-200 p-5 space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                      <QrCode className="w-4 h-4 text-emerald-800" />
                      Pembayaran Instan ({settings.paymentGatewayProvider})
                    </div>
                    <div className="bg-stone-50 border border-stone-200 rounded-lg p-4 text-center space-y-2">
                      <div className="mx-auto w-28 h-28 bg-white border border-stone-300 rounded-lg flex items-center justify-center">
                        <QrCode className="w-20 h-20 text-stone-800" />
                      </div>
                      <p className="text-xs text-stone-600">
                        Ref: <span className="font-mono-tabular font-semibold">{createdOrder.paymentRef}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleInstantPaymentConfirm}
                      disabled={confirmingPay}
                      className="w-full rounded-lg py-2.5 px-4 text-sm font-semibold text-white transition-colors disabled:opacity-60"
                      style={{ backgroundColor: settings.primaryColor || '#1E3F20' }}
                    >
                      {confirmingPay
                        ? 'Memverifikasi Pembayaran...'
                        : 'Konfirmasi Pembayaran Instan Sekarang'}
                    </button>
                  </div>
                )}

              {createdOrder.paymentStatus === 'Lunas' && (
                <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
                  <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-700" />
                  <div>
                    <p className="font-semibold">Pembayaran Terkonfirmasi Lunas</p>
                    <p className="mt-1 text-emerald-800">
                      Notifikasi otomatis telah dikirim ke dasbor staf kebun. Pesanan Anda sedang disiapkan dari panen segar hari ini.
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-2.5 pt-2">
                <a
                  href={buildWhatsAppHref()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white py-2.5 px-4 text-sm font-semibold text-stone-900 hover:bg-stone-50 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-700" />
                  Kirim Rincian ke WhatsApp Kebun
                </a>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="w-full rounded-lg bg-stone-100 py-2.5 px-4 text-xs font-medium text-stone-700 hover:bg-stone-200 transition-colors"
                >
                  Selesai & Kembali ke Katalog
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <ShoppingBag className="w-10 h-10 text-stone-300 mx-auto" />
              <p className="text-sm font-medium text-stone-700">Keranjang belanja masih kosong</p>
              <p className="text-xs text-stone-500 max-w-xs mx-auto">
                Pilih pisang, sayuran, atau kelapa segar dari etalase untuk memulai pemesanan online.
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-stone-200 border-b border-stone-200 pb-4">
                {items.map((item) => (
                  <div key={item.product.id} className="py-3.5 flex items-center gap-3.5">
                    <img
                      src={item.product.imageUrl}
                      alt={item.product.name}
                      referrerPolicy="no-referrer"
                      className="w-16 h-12 rounded-lg object-cover bg-stone-100 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-stone-900 truncate">
                        {item.product.name}
                      </p>
                      <p className="text-xs text-stone-500 tabular-nums">
                        {formatRupiah(item.product.price)} / {item.product.unit}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.product.id, -1)}
                        className="w-7 h-7 rounded-md border border-stone-300 flex items-center justify-center text-stone-700 hover:bg-stone-50"
                        aria-label="Kurangi jumlah"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center text-xs font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.product.id, 1)}
                        disabled={item.quantity >= item.product.stock}
                        className="w-7 h-7 rounded-md border border-stone-300 flex items-center justify-center text-stone-700 hover:bg-stone-50 disabled:opacity-40"
                        aria-label="Tambah jumlah"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.product.id)}
                        className="p-1.5 text-stone-400 hover:text-red-600 ml-1"
                        aria-label="Hapus item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form id="checkout-form" onSubmit={handleCheckout} className="space-y-4">
                <div className="flex items-center justify-between text-xs text-stone-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-800" />
                    Data kontak & alamat dienkripsi AES-256-GCM
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Nama Pemesan *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Mis. Ibu Siti Aminah"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Nomor WhatsApp *
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Email (Untuk Notifikasi Update Pesanan)
                  </label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Metode Pengiriman
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {['Kurir Kebun', 'Ambil di Kebun'].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setDeliveryMethod(m)}
                        className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                          deliveryMethod === m
                            ? 'border-stone-900 bg-stone-900 text-white'
                            : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Alamat Pengiriman / Keterangan Ambil *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Dusun, Desa, Kecamatan, patokan rumah..."
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Pembayaran Pihak Ketiga
                  </label>
                  <div className="space-y-2">
                    {PAYMENT_OPTIONS.map((opt) => (
                      <label
                        key={opt.id}
                        className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                          paymentMethod === opt.id
                            ? 'border-emerald-800 bg-emerald-50/40'
                            : 'border-stone-200 hover:bg-stone-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={opt.id}
                          checked={paymentMethod === opt.id}
                          onChange={(e) => setPaymentMethod(e.target.value)}
                          className="mt-0.5 accent-emerald-800"
                        />
                        <div className="text-xs">
                          <p className="font-semibold text-stone-900">{opt.label}</p>
                          <p className="text-stone-500 mt-0.5">{opt.desc}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Catatan Tambahan
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Mis. Pisang pilih yang siap santap hari ini"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
                  />
                </div>
              </form>
            </>
          )}
        </div>

        {!createdOrder && items.length > 0 && (
          <div className="border-t border-stone-200 px-6 py-4 bg-stone-50 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-stone-600">Total Belanja</span>
              <span className="text-lg font-bold text-stone-900 tabular-nums">
                {formatRupiah(subtotal)}
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="submit"
                form="checkout-form"
                disabled={submitting}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg py-2.5 px-4 text-sm font-semibold text-white transition-colors disabled:opacity-60"
                style={{ backgroundColor: settings.primaryColor || '#1E3F20' }}
              >
                <CreditCard className="w-4 h-4" />
                {submitting ? 'Memproses...' : 'Buat Pesanan Online'}
              </button>
              <a
                href={buildWhatsAppHref()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white py-2.5 px-4 text-xs font-semibold text-stone-800 hover:bg-stone-100 transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 text-emerald-700" />
                Via WhatsApp
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

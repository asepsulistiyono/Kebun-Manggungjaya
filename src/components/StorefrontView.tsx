import React, { useMemo, useState } from 'react';
import {
  Clock,
  Leaf,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  ShoppingBag,
  Star,
  X,
} from 'lucide-react';
import { GalleryPhoto, Product, Review, SiteSettings } from '../types.ts';
import { formatRupiah } from '../lib/reports.ts';
import { fetchJson } from '../lib/http.ts';
import { FarmLocationMap } from './FarmLocationMap.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface StorefrontViewProps {
  settings: SiteSettings;
  products: Product[];
  gallery: GalleryPhoto[];
  reviews: Review[];
  onAddToCart: (product: Product) => void;
  onRefreshStorefront: () => void;
  onOpenAdmin: () => void;
}

const CATEGORIES = ['Semua', 'Pisang', 'Sayuran', 'Kelapa'] as const;
const GALLERY_CATEGORIES = [
  'Semua',
  'Panen Harian',
  'Pisang',
  'Sayuran',
  'Kelapa',
  'Lahan Kebun',
] as const;

const FALLBACK_GALLERY_PHOTOS: GalleryPhoto[] = [
  {
    id: -1,
    title: 'Sortir Panen Pagi Pisang & Sayuran',
    caption:
      'Hasil petik subuh pukul 06:00 WIB di saung sortir Kebun ManggungJaya sebelum dikirim ke pelanggan.',
    category: 'Panen Harian',
    imageUrl: '/src/assets/images/gallery_panen_pagi_1796636749499.jpg',
    harvestDate: '2026-12-07',
    sheetRowId: 'ROW-1',
    source: 'farm_studio',
  },
  {
    id: -2,
    title: 'Hamparan Kebun ManggungJaya Pagi Hari',
    caption:
      'Blok tanaman pisang, bedengan sayuran organik, dan barisan pohon kelapa di Desa ManggungJaya, Cilamaya Kulon.',
    category: 'Lahan Kebun',
    imageUrl: '/src/assets/images/hero_kebun_manggungjaya_1796636748803.jpg',
    harvestDate: '2026-12-07',
    sheetRowId: 'ROW-2',
    source: 'farm_studio',
  },
  {
    id: -3,
    title: 'Pisang Kepok & Cavendish Grade A',
    caption: 'Matang pohon tanpa karbit, kulit mulus dan manis alami siap kemas.',
    category: 'Pisang',
    imageUrl: '/src/assets/images/product_pisang_manggungjaya_1796636749397.jpg',
    harvestDate: '2026-12-06',
    sheetRowId: 'ROW-3',
    source: 'farm_studio',
  },
  {
    id: -4,
    title: 'Sayuran Hijau Segar Berembun Pagi',
    caption:
      'Kangkung, bayam hijau, dan sawi caisim dipetik sebelum matahari terik agar daun tetap renyah dan bebas layu.',
    category: 'Sayuran',
    imageUrl: '/src/assets/images/product_sayuran_segar_1796636750235.jpg',
    harvestDate: '2026-12-07',
    sheetRowId: 'ROW-5',
    source: 'farm_studio',
  },
  {
    id: -5,
    title: 'Kelapa Muda Hijau Embun Pagi',
    caption: 'Ditebang langsung sesuai permintaan hari ini agar kesegaran air kelapa tetap terjaga.',
    category: 'Kelapa',
    imageUrl: '/src/assets/images/product_kelapa_muda_1796636750023.jpg',
    harvestDate: '2026-12-06',
    sheetRowId: 'ROW-4',
    source: 'farm_studio',
  },
];

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  settings,
  products,
  gallery,
  reviews,
  onAddToCart,
  onRefreshStorefront,
  onOpenAdmin,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [selectedGalleryCategory, setSelectedGalleryCategory] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [lightboxPhoto, setLightboxPhoto] = useState<GalleryPhoto | null>(null);

  // Review form state
  const [revName, setRevName] = useState('');
  const [revRole, setRevRole] = useState('');
  const [revProduct, setRevProduct] = useState('Pisang Kepok Kuning Pilihan');
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = selectedCategory === 'Semua' || p.category === selectedCategory;
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.variety.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  const effectiveGallery = gallery.length > 0 ? gallery : FALLBACK_GALLERY_PHOTOS;

  const filteredGallery = useMemo(() => {
    if (selectedGalleryCategory === 'Semua') return effectiveGallery;
    return effectiveGallery.filter((p) => p.category === selectedGalleryCategory);
  }, [effectiveGallery, selectedGalleryCategory]);

  const handleImageError = (key: string) => {
    setBrokenImages((prev) => ({ ...prev, [key]: true }));
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReview(true);
    setReviewFeedback(null);
    try {
      await fetchJson('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: revName,
          customerRole: revRole || 'Pelanggan Kebun',
          rating: revRating,
          productName: revProduct,
          comment: revComment,
        }),
      });
      setRevName('');
      setRevRole('');
      setRevComment('');
      setRevRating(5);
      setReviewFeedback('Terima kasih! Ulasan Anda telah ditampilkan.');
      onRefreshStorefront();
    } catch (err: any) {
      setReviewFeedback(err.message || 'Gagal mengirim ulasan.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)
      : '5.0';

  const waDirectUrl = `https://wa.me/${settings.whatsappNumber}?text=${encodeURIComponent(
    `Halo ${settings.farmName}, saya ingin bertanya ketersediaan hasil panen hari ini.`
  )}`;

  return (
    <main className="bg-[#FAFAF9]">
      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-6 pt-10 pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium tracking-wide text-stone-500">
              Desa ManggungJaya · Cilamaya Kulon, Karawang
            </p>
            <h1
              className="font-display font-bold text-stone-900 leading-[1.12] tracking-tight"
              style={{
                fontSize: 'clamp(2.2rem, 3.8vw, 3.35rem)',
                textWrap: 'balance',
              }}
            >
              Panen Pagi Pisang, Sayuran &amp; Kelapa Langsung dari Kebun
            </h1>
            <p className="text-base text-stone-600 leading-relaxed max-w-xl">
              {settings.tagline}. Dipetik segar setiap subuh tanpa perantara, siap diantar kurir kebun atau diambil langsung di Desa ManggungJaya.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <a
                href="#katalog"
                className="inline-flex items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold text-white transition-transform active:scale-[0.99] whitespace-nowrap shrink-0"
                style={{ backgroundColor: settings.primaryColor || '#1E3F20' }}
              >
                <ShoppingBag className="w-4 h-4" />
                Belanja Hasil Panen
              </a>
              <a
                href={waDirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-5 py-3 text-sm font-medium text-stone-800 hover:bg-stone-50 transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-4 h-4 text-emerald-700" />
                Pesan via WhatsApp
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="w-full h-72 sm:h-96 lg:h-full min-h-[340px] rounded-2xl overflow-hidden border border-stone-200 bg-stone-200">
              {brokenImages['hero'] ? (
                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-emerald-950 to-stone-900 text-stone-100 p-8 text-center">
                  <Leaf className="w-10 h-10 mb-3 text-amber-400" />
                  <p className="font-display text-xl font-semibold">{settings.farmName}</p>
                </div>
              ) : (
                <img
                  src="/src/assets/images/hero_kebun_manggungjaya_1796636748803.jpg"
                  alt="Hamparan Kebun ManggungJaya di Cilamaya Kulon dengan pohon pisang, sayuran, dan kelapa"
                  referrerPolicy="no-referrer"
                  onError={() => handleImageError('hero')}
                  className="w-full h-full object-cover"
                />
              )}
            </div>
          </div>
        </div>

        {/* 4-column farm highlights strip below hero split */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-6 border-y border-stone-200 py-6">
          <div>
            <p className="text-xs text-stone-500">Jadwal Petik</p>
            <p className="mt-1 text-sm font-semibold text-stone-900">Setiap Pagi 05:30 WIB</p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Komoditas Utama</p>
            <p className="mt-1 text-sm font-semibold text-stone-900">Pisang, Sayuran &amp; Kelapa</p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Metode Bayar</p>
            <p className="mt-1 text-sm font-semibold text-stone-900">QRIS, VA Bank, E-Wallet, COD</p>
          </div>
          <div>
            <p className="text-xs text-stone-500">Kepercayaan Pelanggan</p>
            <p className="mt-1 text-sm font-semibold text-stone-900 tabular-nums">
              {avgRating} / 5.0 ({reviews.length} Ulasan)
            </p>
          </div>
        </div>
      </section>

      {/* Katalog Tanaman & Harga Jual */}
      <section id="katalog" className="max-w-6xl mx-auto px-6 py-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
          <div>
            <p className="text-xs font-medium text-stone-500">Katalog Hasil Panen</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 mt-1">
              Jenis Tanaman &amp; Harga Jual Hari Ini
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari pisang, kangkung, kelapa..."
                className="w-full sm:w-56 rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg overflow-x-auto">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategory === cat
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-12 text-center">
            <p className="text-sm font-medium text-stone-700">
              Tidak ada tanaman yang cocok dengan pencarian Anda.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('Semua');
                setSearchQuery('');
              }}
              className="mt-3 text-xs font-semibold text-emerald-900 underline"
            >
              Tampilkan semua hasil panen
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => {
              const imgKey = `prod-${product.id}`;
              const outOfStock = !product.isAvailable || product.stock <= 0;
              const waItemUrl = `https://wa.me/${settings.whatsappNumber}?text=${encodeURIComponent(
                `Halo ${settings.farmName}, saya ingin memesan ${product.name} (${formatRupiah(product.price)}/${product.unit}). Apakah stok tersedia?`
              )}`;

              return (
                <article
                  key={product.id}
                  className="bg-white rounded-xl border border-stone-200 overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-sm"
                >
                  <div className="aspect-[4/3] w-full bg-stone-100 overflow-hidden">
                    {brokenImages[imgKey] ? (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-stone-100 text-stone-500 p-4 text-center">
                        <Leaf className="w-8 h-8 mb-2" />
                        <span className="text-xs font-medium">{product.name}</span>
                      </div>
                    ) : (
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        onError={() => handleImageError(imgKey)}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>

                  <div className="p-5 flex-1 flex flex-col">
                    <div className="flex items-center gap-2 text-xs text-stone-500">
                      <span>{product.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{product.variety}</span>
                    </div>

                    <h3 className="mt-1.5 text-base font-semibold text-stone-900 leading-snug">
                      {product.name}
                    </h3>

                    <p className="mt-2 text-xs text-stone-600 leading-relaxed line-clamp-2 flex-1">
                      {product.description}
                    </p>

                    <div className="mt-4 pt-3.5 border-t border-stone-100 flex items-baseline justify-between gap-2">
                      <div>
                        <span className="text-base font-bold text-stone-900 tabular-nums">
                          {formatRupiah(product.price)}
                        </span>
                        <span className="text-xs text-stone-500"> / {product.unit}</span>
                      </div>
                      <span
                        className={`text-xs font-medium tabular-nums ${
                          outOfStock ? 'text-red-700' : 'text-stone-600'
                        }`}
                      >
                        {outOfStock ? 'Stok Habis' : `Stok: ${product.stock} ${product.unit}`}
                      </span>
                    </div>

                    <div className="mt-3 text-[11px] text-stone-500 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{product.harvestSchedule}</span>
                    </div>

                    <div className="mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => onAddToCart(product)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-3.5 text-xs font-semibold text-white transition-colors disabled:opacity-40 whitespace-nowrap"
                        style={{ backgroundColor: settings.primaryColor || '#1E3F20' }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {outOfStock ? 'Habis' : 'Tambah ke Keranjang'}
                      </button>
                      <a
                        href={waItemUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white p-2 text-stone-700 hover:bg-stone-50 transition-colors shrink-0"
                        title="Pesan produk ini via WhatsApp"
                        aria-label={`Pesan ${product.name} via WhatsApp`}
                      >
                        <MessageCircle className="w-4 h-4 text-emerald-700" />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Galeri Foto Kesegaran Panen Harian */}
      <section id="galeri" className="border-t border-stone-200 bg-white py-14">
        <div className="max-w-6xl mx-auto px-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-medium text-stone-500">
                Dokumentasi Kesegaran Harian · Terhubung Google Sheets
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 mt-1">
                Galeri Foto Panen Kebun
              </h2>
              <p className="text-xs text-stone-500 mt-1.5 tabular-nums">
                Menampilkan {filteredGallery.length} dari {effectiveGallery.length} foto dokumentasi panen terbaru
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg overflow-x-auto">
              {GALLERY_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedGalleryCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedGalleryCategory === cat
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {filteredGallery.length === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-[#FAFAF9] p-10 text-center">
              <p className="text-sm font-medium text-stone-700">
                Belum ada dokumentasi foto untuk kategori {selectedGalleryCategory}.
              </p>
              <button
                type="button"
                onClick={() => setSelectedGalleryCategory('Semua')}
                className="mt-3 text-xs font-semibold text-emerald-900 underline"
              >
                Tampilkan semua foto galeri
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredGallery.map((photo) => {
                const gKey = `gal-${photo.id}`;
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setLightboxPhoto(photo)}
                    className="text-left group rounded-xl border border-stone-200 overflow-hidden bg-[#FAFAF9] transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-sm"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-stone-100">
                      {brokenImages[gKey] ? (
                        <div className="w-full h-full flex flex-col items-center justify-center p-4 text-stone-500">
                          <Leaf className="w-7 h-7 mb-1.5" />
                          <span className="text-xs">{photo.title}</span>
                        </div>
                      ) : (
                        <img
                          src={photo.imageUrl}
                          alt={photo.title}
                          referrerPolicy="no-referrer"
                          onError={() => handleImageError(gKey)}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      )}
                    </div>
                    <div className="p-4">
                      <div className="flex items-center gap-1.5 text-[11px] text-stone-500 tabular-nums">
                        <span>{photo.harvestDate}</span>
                        <span aria-hidden="true">·</span>
                        <span>{photo.category}</span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-stone-900 line-clamp-1">
                        {photo.title}
                      </h3>
                      <p className="mt-1 text-xs text-stone-600 line-clamp-2">{photo.caption}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Lokasi Kebun (Google Maps Platform) */}
      <section id="lokasi" className="border-t border-stone-200 bg-[#FAFAF9] py-14">
        <div className="max-w-6xl mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-4 space-y-5">
              <div>
                <p className="text-xs font-medium text-stone-500">Peta &amp; Rute Pengiriman</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 mt-1">
                  Lokasi Kebun Kami
                </h2>
              </div>

              <div className="space-y-4 text-sm text-stone-700 border-t border-stone-200 pt-4">
                <div className="flex items-start gap-3">
                  <MapPin className="w-4 h-4 text-stone-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-stone-900">Alamat Kebun</p>
                    <p className="text-xs text-stone-600 mt-0.5 leading-relaxed">
                      {settings.addressText}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-stone-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-stone-900">Jam Operasional &amp; Ambil di Kebun</p>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Senin – Minggu · 06:00 – 17:00 WIB
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <MessageCircle className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold text-stone-900">Kontak WhatsApp Kebun</p>
                    <p className="text-xs text-stone-600 mt-0.5 font-mono-tabular">
                      +{settings.whatsappNumber}
                    </p>
                  </div>
                </div>
              </div>

              <a
                href={waDirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg py-2.5 px-4 text-xs font-semibold text-white transition-colors"
                style={{ backgroundColor: settings.primaryColor || '#1E3F20' }}
              >
                <MessageCircle className="w-4 h-4" />
                Hubungi Admin via WhatsApp
              </a>
            </div>

            <div className="lg:col-span-8">
              <FarmLocationMap settings={settings} />
            </div>
          </div>
        </div>
      </section>

      {/* Ulasan Pelanggan */}
      <section id="ulasan" className="border-t border-stone-200 bg-white py-14">
        <div className="max-w-6xl mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-7 space-y-6">
              <div>
                <p className="text-xs font-medium text-stone-500">Kepercayaan Pembeli</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 mt-1">
                  Ulasan Pelanggan Kebun
                </h2>
              </div>

              <div className="divide-y divide-stone-200 border-t border-stone-200">
                {reviews.map((rev) => (
                  <div key={rev.id} className="py-5 space-y-2.5">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        {rev.avatarUrl && !brokenImages[`rev-${rev.id}`] ? (
                          <img
                            src={rev.avatarUrl}
                            alt={rev.customerName}
                            referrerPolicy="no-referrer"
                            onError={() => handleImageError(`rev-${rev.id}`)}
                            className="w-10 h-10 rounded-full object-cover border border-stone-200"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-stone-100 border border-stone-200 flex items-center justify-center text-xs font-bold text-stone-700">
                            {rev.customerName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="text-sm font-semibold text-stone-900">{rev.customerName}</p>
                          <p className="text-xs text-stone-500">
                            {rev.customerRole} · {rev.productName}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 text-amber-500 shrink-0" aria-label={`Rating ${rev.rating} dari 5`}>
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`w-3.5 h-3.5 ${
                              i < rev.rating ? 'fill-amber-500 text-amber-500' : 'text-stone-300'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="text-sm text-stone-700 leading-relaxed">{rev.comment}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5">
              <form
                onSubmit={handleReviewSubmit}
                className="rounded-xl border border-stone-200 bg-[#FAFAF9] p-6 space-y-4"
              >
                <h3 className="text-base font-semibold text-stone-900">Bagikan Pengalaman Anda</h3>
                <p className="text-xs text-stone-500">
                  Ulasan Anda membantu warga Cilamaya dan Karawang mengenal kualitas panen kami.
                </p>

                {reviewFeedback && (
                  <div className="rounded-lg border border-stone-200 bg-white px-3.5 py-2.5 text-xs text-stone-800">
                    {reviewFeedback}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Nama *</label>
                  <input
                    type="text"
                    required
                    value={revName}
                    onChange={(e) => setRevName(e.target.value)}
                    placeholder="Nama Anda"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Profesi / Usaha (Opsional)
                  </label>
                  <input
                    type="text"
                    value={revRole}
                    onChange={(e) => setRevRole(e.target.value)}
                    placeholder="Mis. Ibu Rumah Tangga / Pemilik Kafe"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Produk</label>
                    <select
                      value={revProduct}
                      onChange={(e) => setRevProduct(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Penilaian</label>
                    <select
                      value={revRating}
                      onChange={(e) => setRevRating(Number(e.target.value))}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs"
                    >
                      <option value={5}>5 Bintang — Sangat Segar</option>
                      <option value={4}>4 Bintang — Bagus</option>
                      <option value={3}>3 Bintang — Cukup</option>
                      <option value={2}>2 Bintang — Kurang</option>
                      <option value={1}>1 Bintang — Buruk</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Ulasan *</label>
                  <textarea
                    required
                    rows={3}
                    value={revComment}
                    onChange={(e) => setRevComment(e.target.value)}
                    placeholder="Ceritakan kesegaran pisang, sayuran, atau kelapa yang Anda terima..."
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submittingReview}
                  className="w-full rounded-lg py-2.5 px-4 text-xs font-semibold text-white transition-colors disabled:opacity-60"
                  style={{ backgroundColor: settings.primaryColor || '#1E3F20' }}
                >
                  {submittingReview ? 'Mengirim...' : 'Kirim Ulasan'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* Lightbox Modal for Gallery */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="bg-white rounded-xl max-w-2xl w-full overflow-hidden border border-stone-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[4/3] bg-stone-100">
              <img
                src={lightboxPhoto.imageUrl}
                alt={lightboxPhoto.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="absolute top-3 right-3 rounded-lg bg-white/90 p-2 text-stone-800 hover:bg-white"
                aria-label="Tutup pratinjau"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 tabular-nums">
                {lightboxPhoto.harvestDate} · {lightboxPhoto.category}
              </p>
              <h3 className="text-lg font-semibold text-stone-900 mt-1">{lightboxPhoto.title}</h3>
              <p className="text-sm text-stone-600 mt-1.5">{lightboxPhoto.caption}</p>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-stone-200 bg-[#FAFAF9] py-8">
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-stone-500">
          <div>
            <p className="font-semibold text-stone-800">{settings.farmName}</p>
            <p className="mt-0.5">{settings.addressText}</p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <PWAInstallButton />
            <a href="#katalog" className="hover:text-stone-900 transition-colors">
              Katalog
            </a>
            <a href="#galeri" className="hover:text-stone-900 transition-colors">
              Galeri
            </a>
            <a href="#lokasi" className="hover:text-stone-900 transition-colors">
              Lokasi
            </a>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="hover:text-stone-900 transition-colors font-medium"
            >
              Panel Admin
            </button>
          </div>
        </div>
      </footer>
    </main>
  );
};

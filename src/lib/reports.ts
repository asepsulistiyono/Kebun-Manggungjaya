import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import { OrderRecord, Product, SiteSettings } from '../types.ts';

export function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export function exportSalesReportPdf(
  orders: OrderRecord[],
  products: Product[],
  settings: SiteSettings,
  periodLabel: string
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const totalRevenue = orders
    .filter((o) => o.orderStatus !== 'Dibatalkan')
    .reduce((sum, o) => sum + o.totalAmount, 0);
  const paidOrders = orders.filter((o) => o.paymentStatus === 'Lunas').length;

  doc.setFontSize(18);
  doc.setTextColor(30, 63, 32);
  doc.text(settings.farmName, 14, 18);

  doc.setFontSize(10);
  doc.setTextColor(90, 90, 90);
  doc.text(settings.addressText, 14, 24);
  doc.text(`Laporan Penjualan & Stok Periode: ${periodLabel}`, 14, 30);
  doc.text(`Dicetak pada: ${new Date().toLocaleString('id-ID')}`, 14, 35);

  doc.setDrawColor(220, 220, 220);
  doc.line(14, 39, 196, 39);

  doc.setFontSize(11);
  doc.setTextColor(28, 25, 23);
  doc.text(`Total Transaksi: ${orders.length} pesanan (${paidOrders} lunas)`, 14, 46);
  doc.text(`Total Pendapatan: ${formatRupiah(totalRevenue)}`, 14, 52);

  autoTable(doc, {
    startY: 58,
    head: [['Kode', 'Tanggal', 'Pelanggan', 'Metode Bayar', 'Status', 'Total']],
    body: orders.map((o) => [
      o.orderCode,
      new Date(o.createdAt).toLocaleDateString('id-ID'),
      o.customerName,
      `${o.paymentMethod} (${o.paymentStatus})`,
      o.orderStatus,
      formatRupiah(o.totalAmount),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [30, 63, 32], textColor: [255, 255, 255] },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120;
  doc.setFontSize(12);
  doc.setTextColor(30, 63, 32);
  doc.text('Ringkasan Stok Tanaman & Harga Jual Terkini', 14, finalY + 12);

  autoTable(doc, {
    startY: finalY + 16,
    head: [['SKU', 'Nama Produk', 'Kategori', 'Harga', 'Stok']],
    body: products.map((p) => [
      p.sku,
      p.name,
      p.category,
      `${formatRupiah(p.price)} / ${p.unit}`,
      `${p.stock} ${p.unit}`,
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [217, 119, 6], textColor: [255, 255, 255] },
  });

  const safePeriod = periodLabel.replace(/[^a-zA-Z0-9-_]/g, '-');
  doc.save(`Laporan-Penjualan-${safePeriod}.pdf`);
}

export async function exportSalesReportExcel(
  orders: OrderRecord[],
  products: Product[],
  settings: SiteSettings,
  periodLabel: string
) {
  const totalRevenue = orders
    .filter((o) => o.orderStatus !== 'Dibatalkan')
    .reduce((acc, o) => acc + o.totalAmount, 0);

  const summaryRows: Row[] = [
    [
      { value: 'Keterangan', fontWeight: 'bold' },
      { value: 'Nilai', fontWeight: 'bold' },
    ],
    [{ value: 'Nama Kebun' }, { value: settings.farmName }],
    [{ value: 'Lokasi' }, { value: settings.addressText }],
    [{ value: 'Periode Laporan' }, { value: periodLabel }],
    [{ value: 'Jumlah Pesanan' }, { value: orders.length, type: Number }],
    [{ value: 'Total Pendapatan (IDR)' }, { value: totalRevenue, type: Number }],
  ];

  const ordersRows: Row[] = [
    [
      { value: 'Kode Pesanan', fontWeight: 'bold' },
      { value: 'Tanggal', fontWeight: 'bold' },
      { value: 'Pelanggan', fontWeight: 'bold' },
      { value: 'Email', fontWeight: 'bold' },
      { value: 'Pengiriman', fontWeight: 'bold' },
      { value: 'Pembayaran', fontWeight: 'bold' },
      { value: 'Status Bayar', fontWeight: 'bold' },
      { value: 'Status Pesanan', fontWeight: 'bold' },
      { value: 'Total (IDR)', fontWeight: 'bold' },
      { value: 'Item Dibeli', fontWeight: 'bold' },
    ],
    ...orders.map((o): Row => [
      { value: o.orderCode },
      { value: new Date(o.createdAt).toLocaleString('id-ID') },
      { value: o.customerName },
      { value: o.customerEmail || '-' },
      { value: o.deliveryMethod },
      { value: o.paymentMethod },
      { value: o.paymentStatus },
      { value: o.orderStatus },
      { value: o.totalAmount, type: Number },
      { value: o.items.map((i) => `${i.productName} (${i.quantity} ${i.unit})`).join(', ') },
    ]),
  ];

  const productsRows: Row[] = [
    [
      { value: 'SKU', fontWeight: 'bold' },
      { value: 'Nama Tanaman', fontWeight: 'bold' },
      { value: 'Kategori', fontWeight: 'bold' },
      { value: 'Varietas', fontWeight: 'bold' },
      { value: 'Satuan', fontWeight: 'bold' },
      { value: 'Harga (IDR)', fontWeight: 'bold' },
      { value: 'Stok Tersedia', fontWeight: 'bold' },
      { value: 'Jadwal Panen', fontWeight: 'bold' },
    ],
    ...products.map((p): Row => [
      { value: p.sku },
      { value: p.name },
      { value: p.category },
      { value: p.variety },
      { value: p.unit },
      { value: p.price, type: Number },
      { value: p.stock, type: Number },
      { value: p.harvestSchedule },
    ]),
  ];

  const safePeriod = periodLabel.replace(/[^a-zA-Z0-9-_]/g, '-');
  await writeXlsxFile([
    { sheet: 'Ringkasan', data: summaryRows },
    { sheet: 'Penjualan', data: ordersRows },
    { sheet: 'Stok_Tanaman', data: productsRows },
  ]).toFile(`Laporan-Penjualan-${safePeriod}.xlsx`);
}

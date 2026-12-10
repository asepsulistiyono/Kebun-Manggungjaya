export interface SheetGalleryRow {
  harvestDate: string;
  title: string;
  category: string;
  imageUrl: string;
  caption: string;
  sheetRowId: string;
}

export async function createFarmGallerySheet(
  accessToken: string,
  farmName: string,
  tabName = 'GaleriPanen'
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: `${farmName} — Media Galeri Panen Harian`,
      },
      sheets: [
        {
          properties: {
            title: tabName,
          },
        },
      ],
    }),
  });

  if (!createRes.ok) {
    const err = await createRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Gagal membuat Google Sheet baru.');
  }

  const created = await createRes.json();
  const spreadsheetId: string = created.spreadsheetId;

  // Populate header row and starter example rows
  const values = [
    ['Tanggal Panen', 'Judul Foto', 'Kategori', 'URL Foto', 'Catatan Kesegaran'],
    [
      new Date().toISOString().slice(0, 10),
      'Panen Pagi Pisang Kepok & Sayuran',
      'Panen Harian',
      `${window.location.origin}/src/assets/images/gallery_panen_pagi_1796636749499.jpg`,
      'Disortir pukul 06:00 WIB langsung dari kebun Desa ManggungJaya.',
    ],
    [
      new Date().toISOString().slice(0, 10),
      'Kelapa Muda Hijau Segar',
      'Kelapa',
      `${window.location.origin}/src/assets/images/product_kelapa_muda_1796636750023.jpg`,
      'Ditebang segar pagi hari, air manis alami.',
    ],
  ];

  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      `${tabName}!A1:E3`
    )}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values }),
    }
  );

  return {
    spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
  };
}

export async function readGalleryFromSheet(
  accessToken: string,
  spreadsheetId: string,
  preferredTabName?: string
): Promise<{ tabUsed: string; rows: SheetGalleryRow[] }> {
  // Fetch spreadsheet metadata first to avoid hardcoding sheet tab names
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!metaRes.ok) {
    const err = await metaRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Gagal membaca metadata Google Sheet. Pastikan ID Sheet benar dan Anda memiliki akses.');
  }

  const meta = await metaRes.json();
  const sheetTitles: string[] = (meta.sheets || []).map((s: any) => s?.properties?.title).filter(Boolean);
  if (sheetTitles.length === 0) {
    throw new Error('Spreadsheet tidak memiliki tab lembar kerja.');
  }

  const tabUsed =
    preferredTabName && sheetTitles.includes(preferredTabName)
      ? preferredTabName
      : sheetTitles[0];

  const valuesRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
      `${tabUsed}!A2:E200`
    )}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!valuesRes.ok) {
    const err = await valuesRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Gagal membaca isi baris Google Sheet.');
  }

  const data = await valuesRes.json();
  const rawRows: string[][] = data.values || [];

  const rows: SheetGalleryRow[] = rawRows
    .map((cols, index) => ({
      harvestDate: (cols[0] || new Date().toISOString().slice(0, 10)).trim(),
      title: (cols[1] || '').trim(),
      category: (cols[2] || 'Panen Harian').trim(),
      imageUrl: (cols[3] || '').trim(),
      caption: (cols[4] || '').trim(),
      sheetRowId: `${spreadsheetId.slice(0, 8)}:${tabUsed}:R${index + 2}`,
    }))
    .filter((r) => r.title.length > 0 && r.imageUrl.length > 0);

  return { tabUsed, rows };
}

export async function appendGalleryRowToSheet(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  row: Omit<SheetGalleryRow, 'sheetRowId'>
): Promise<string> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
      `${tabName}!A:E`
    )}:append?valueInputOption=USER_ENTERED`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [[row.harvestDate, row.title, row.category, row.imageUrl, row.caption]],
      }),
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Gagal menambahkan baris foto ke Google Sheet.');
  }

  const result = await res.json();
  return result?.updates?.updatedRange || `APPEND-${Date.now()}`;
}

export async function sendOrderEmailViaGmail(
  accessToken: string,
  toEmail: string,
  subject: string,
  bodyText: string
): Promise<void> {
  const utf8Subject = `=?utf-8?B?${btoa(unescape(encodeURIComponent(subject)))}?=`;
  const mimeMessage = [
    `To: ${toEmail}`,
    `Subject: ${utf8Subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    btoa(unescape(encodeURIComponent(bodyText))),
  ].join('\r\n');

  const raw = btoa(mimeMessage).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Gagal mengirim email notifikasi via Gmail.');
  }
}

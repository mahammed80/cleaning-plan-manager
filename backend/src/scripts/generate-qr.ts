import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { loadConfig } from '../config.js';
import { createContext } from '../lib/context.js';
import { normalizeTime } from '../lib/time.js';

/**
 * Namespaced QR payload: ok:room:v1:<room_id>:<qr_token>
 * The room id is not a secret; it lets the app resolve the room offline from
 * its cached schedule. The qr_token stays secret and is what the server checks.
 */
export const QR_PAYLOAD_PREFIX = 'ok:room:v1:';

export function qrPayloadFor(roomId: string, qrToken: string): string {
  return `${QR_PAYLOAD_PREFIX}${roomId}:${qrToken}`;
}

export function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'room'
  );
}

export interface QrCardRoom {
  id: string;
  name: string;
  floor: number;
  qr_token: string;
  window_start?: string | null;
  window_end?: string | null;
}

export const DEFAULT_QR_OUTPUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../qr-codes');

function renderQrCardsPdf(
  rooms: QrCardRoom[],
  images: Map<string, Buffer>,
): Promise<Buffer> {
  return new Promise((resolvePromise, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: 'Cleaning Plan · Room QR cards' } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolvePromise(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const margin = 28;
    const gap = 12;
    const columns = 2;
    const rows = 3;
    const perPage = columns * rows;
    const cardWidth = (pageWidth - margin * 2 - gap * (columns - 1)) / columns;
    const cardHeight = (pageHeight - margin * 2 - gap * (rows - 1)) / rows;
    const qrSize = 126;

    rooms.forEach((room, index) => {
      const slot = index % perPage;
      if (slot === 0 && index > 0) doc.addPage();
      const col = slot % columns;
      const row = Math.floor(slot / columns);
      const x = margin + col * (cardWidth + gap);
      const y = margin + row * (cardHeight + gap);

      // Card frame
      doc.roundedRect(x, y, cardWidth, cardHeight, 10).lineWidth(0.8).strokeColor('#CFC9BD').stroke();

      const innerX = x + 16;
      const innerWidth = cardWidth - 32;

      // Room name + floor / window
      const safeName = room.name.replace(/[^\x20-\x7E]/g, '?');
      doc.fillColor('#1B2422').font('Helvetica-Bold').fontSize(16).text(safeName, innerX, y + 15, {
        width: innerWidth,
        ellipsis: true,
        lineBreak: false,
      });
      const windowText =
        room.window_start && room.window_end
          ? `Floor ${room.floor}   /   Cleaning window ${normalizeTime(room.window_start)}-${normalizeTime(room.window_end)}`
          : `Floor ${room.floor}`;
      doc.fillColor('#5C6663').font('Helvetica').fontSize(8.5).text(windowText, innerX, y + 37, {
        width: innerWidth,
        lineBreak: false,
      });

      // QR code, centred
      const qrX = x + (cardWidth - qrSize) / 2;
      const qrY = y + 56;
      const png = images.get(room.qr_token);
      if (png) {
        doc.image(png, qrX, qrY, { width: qrSize, height: qrSize });
      }

      // Footer: instruction + short token reference
      doc
        .fillColor('#1B2422')
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text('Scan on entry to confirm cleaning', innerX, qrY + qrSize + 10, {
          width: innerWidth,
          align: 'center',
          lineBreak: false,
        });
      doc
        .fillColor('#8A928F')
        .font('Helvetica')
        .fontSize(7)
        .text(`Cleaning Plan  /  Room ${room.qr_token.slice(0, 10)}`, innerX, y + cardHeight - 20, {
          width: innerWidth,
          align: 'center',
          lineBreak: false,
        });
    });

    doc.end();
  });
}

export async function generateQrCards(
  rooms: QrCardRoom[],
  outputDir: string = DEFAULT_QR_OUTPUT_DIR,
): Promise<{ pdfPath: string; pngPaths: string[] }> {
  await mkdir(outputDir, { recursive: true });
  const images = new Map<string, Buffer>();
  const pngPaths: string[] = [];

  for (const room of rooms) {
    const png = await QRCode.toBuffer(qrPayloadFor(room.id, room.qr_token), {
      type: 'png',
      width: 640,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#1B2422', light: '#FFFFFF' },
    });
    images.set(room.qr_token, png);
    const pngPath = resolve(outputDir, `room-f${room.floor}-${slugify(room.name)}.png`);
    await writeFile(pngPath, png);
    pngPaths.push(pngPath);
  }

  const pdfPath = resolve(outputDir, 'qr-cards.pdf');
  const pdf = await renderQrCardsPdf(rooms, images);
  await writeFile(pdfPath, pdf);

  return { pdfPath, pngPaths };
}

async function runCli(): Promise<void> {
  const config = loadConfig();
  const ctx = createContext(config);
  const { data: roomsData, error: roomsError } = await ctx.db
    .from('rooms')
    .select('id, name, floor, qr_token, cleaning_schedules(window_start, window_end, is_active)')
    .order('floor', { ascending: true })
    .order('name', { ascending: true });
  if (roomsError) throw new Error(roomsError.message);

  const rooms: QrCardRoom[] = ((roomsData ?? []) as unknown as {
    id: string;
    name: string;
    floor: number;
    qr_token: string;
    cleaning_schedules: { window_start: string; window_end: string; is_active: boolean }[];
  }[]).map((room) => {
    const active = room.cleaning_schedules.find((schedule) => schedule.is_active);
    return {
      id: room.id,
      name: room.name,
      floor: room.floor,
      qr_token: room.qr_token,
      window_start: active?.window_start ?? null,
      window_end: active?.window_end ?? null,
    };
  });

  const { pdfPath, pngPaths } = await generateQrCards(rooms);
  console.log(`Generated ${pngPaths.length} QR PNGs and ${pdfPath}`);
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  runCli().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

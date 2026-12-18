import { Check } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { cn, floorLabel, qrPayload } from '@/lib/format';
import type { RoomDTO } from '@/lib/types';

/**
 * Printable A4 sheet of room QR cards: 2 columns x 3 rows per page, matching the
 * backend's qr-cards.pdf layout. Hidden on screen; only shown by the print stylesheet.
 */
export function QrPrintSheet({ rooms }: { rooms: RoomDTO[] }) {
  const pages: RoomDTO[][] = [];
  for (let index = 0; index < rooms.length; index += 6) {
    pages.push(rooms.slice(index, index + 6));
  }

  return (
    <div className="qr-print-sheet hidden print:block">
      {pages.map((pageRooms, pageIndex) => (
        <div
          key={pageIndex}
          className={cn('grid grid-cols-2 gap-[5mm]', pageIndex < pages.length - 1 && '[break-after:page]')}
        >
          {pageRooms.map((room) => (
            <div
              key={room.id}
              className="qr-print-card flex flex-col items-center rounded-[14px] border border-[#C9C3B6] px-4 py-3.5 text-center"
            >
              <div className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
                <span className="flex h-5 w-5 items-center justify-center rounded-[6px] bg-accent text-on-accent">
                  <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                </span>
                Cleaning Plan
              </div>
              <p className="mt-2.5 line-clamp-2 min-h-[2.4em] text-[18px] font-bold leading-tight tracking-[-0.01em] text-ink">
                {room.name}
              </p>
              <p className="mt-0.5 text-[12px] font-medium text-ink-muted">{floorLabel(room.floor)}</p>
              <div className="mt-2.5 rounded-[10px] border border-hairline bg-white p-2">
                <QRCodeSVG value={qrPayload(room)} size={140} level="M" bgColor="#FFFFFF" fgColor="#1B2422" />
              </div>
              <p className="mt-2 text-[11px] font-medium text-ink-muted">Scan to confirm cleaning</p>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

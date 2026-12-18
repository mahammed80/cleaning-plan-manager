import { QR_PAYLOAD_PREFIX } from './config';
import { zonedDateString } from './time';
import type { MyRoomsResponseDTO, TodayRoomDTO } from './types';
import type { QueuedScan } from '../store/queueStore';

export type ScanEvaluation =
  | { ok: true; room: TodayRoomDTO; scannedAt: string; qrToken: string }
  | { ok: false; title: string; message: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN_RE = /^[a-f0-9]{16,64}$/i;

/** Parses "ok:room:v1:<room_id>:<qr_token>" printed on every room QR card. */
export function parseRoomQrPayload(payload: string): { roomId: string; qrToken: string } | null {
  const trimmed = payload.trim();
  if (!trimmed.startsWith(QR_PAYLOAD_PREFIX)) return null;
  const rest = trimmed.slice(QR_PAYLOAD_PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 2) return null;
  const [roomId, qrToken] = parts as [string, string];
  if (!UUID_RE.test(roomId) || !TOKEN_RE.test(qrToken)) return null;
  return { roomId: roomId.toLowerCase(), qrToken };
}

/**
 * Decides whether a scanned code can start a cleaning, using only data that is
 * available offline (the cached "today's rooms" snapshot + the local queue).
 * The server re-validates everything when the scan syncs.
 */
export function evaluateRoomScan(args: {
  payload: string;
  roomsData: MyRoomsResponseDTO | null;
  queueItems: QueuedScan[];
  userId: string;
  now?: Date;
}): ScanEvaluation {
  const { payload, roomsData, queueItems, userId } = args;
  const now = args.now ?? new Date();

  const parsed = parseRoomQrPayload(payload);
  if (!parsed) {
    return {
      ok: false,
      title: 'Unrecognised QR code',
      message: "That code isn't a Cleaning Plan room card. Scan the QR card on the room door.",
    };
  }

  if (!roomsData) {
    return {
      ok: false,
      title: "Today's schedule isn't saved",
      message:
        "You're offline and today's schedule hasn't been downloaded yet. Open Today's rooms while online once, then scan again.",
    };
  }

  const room = roomsData.rooms.find((entry) => entry.room.id === parsed.roomId);
  if (!room) {
    return {
      ok: false,
      title: 'Not on your schedule today',
      message: "This room isn't assigned to you for cleaning today.",
    };
  }

  const today = roomsData.date;
  const alreadyQueued = queueItems.find(
    (item) =>
      item.ownerId === userId &&
      item.room.id === room.room.id &&
      item.state === 'pending' &&
      zonedDateString(new Date(item.scannedAt), roomsData.timezone) === today,
  );
  if (alreadyQueued) {
    return {
      ok: false,
      title: 'Already scanned',
      message: `${room.room.name} is already waiting to sync from this device.`,
    };
  }

  if (room.status === 'done') {
    let time: string | null = null;
    if (room.scan) {
      try {
        time = new Intl.DateTimeFormat('en-GB', {
          timeZone: roomsData.timezone,
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(new Date(room.scan.scanned_at));
      } catch {
        time = null;
      }
    }
    return {
      ok: false,
      title: 'Already cleaned today',
      message: time
        ? `${room.room.name} was already cleaned today at ${time}.`
        : `${room.room.name} was already cleaned today.`,
    };
  }

  return { ok: true, room, scannedAt: now.toISOString(), qrToken: parsed.qrToken };
}

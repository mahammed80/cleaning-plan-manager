import { Printer, RotateCcw } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { toast } from 'sonner';
import { usePrintRooms } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { Modal } from '@/components/ui/Modal';
import { InlineError } from '@/components/ui/States';
import { floorLabel, qrPayload } from '@/lib/format';
import { useUpdateRoom } from '@/lib/queries';
import type { RoomDTO } from '@/lib/types';

interface QrModalProps {
  room: RoomDTO;
  onClose: () => void;
}

export function QrModal({ room, onClose }: QrModalProps) {
  const printRooms = usePrintRooms();
  const regenerate = useUpdateRoom();
  const [confirming, setConfirming] = useState(false);
  const payload = qrPayload(room);

  const handleRegenerate = async () => {
    try {
      await regenerate.mutateAsync({ roomId: room.id, patch: { regenerate_qr: true } });
      setConfirming(false);
      toast.success('QR code regenerated', {
        description: 'Old printed cards for this room no longer scan. Print the new card and replace it.',
      });
    } catch (error) {
      toast.error('Could not regenerate the QR code', {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={regenerate.isPending}
      title="Room QR code"
      description="Staff scan this card with the mobile app to start a cleaning. There is no manual check-off."
      size="md"
      footer={
        <>
          <div className="sm:mr-auto">
            <Button variant="danger" icon={RotateCcw} disabled={regenerate.isPending} onClick={() => setConfirming(true)}>
              Regenerate QR
            </Button>
          </div>
          <Button variant="outline" onClick={onClose} disabled={regenerate.isPending}>
            Close
          </Button>
          <Button icon={Printer} onClick={() => printRooms([room])}>
            Print card
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center">
        <div className="rounded-[16px] border border-hairline bg-white p-4">
          <QRCodeSVG value={payload} size={204} level="M" bgColor="#FFFFFF" fgColor="#1B2422" marginSize={1} />
        </div>
        <p className="mt-3 text-[16px] font-bold text-ink">{room.name}</p>
        <p className="text-[13px] text-ink-muted">{floorLabel(room.floor)}</p>

        <div className="mt-5 w-full rounded-field bg-canvas px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-ink-muted">QR token</p>
            <CopyButton value={room.qr_token} label="Copy QR token" />
          </div>
          <p className="break-all font-mono text-[12px] leading-5 text-ink">{room.qr_token}</p>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-ink-muted">Scanner payload</p>
            <CopyButton value={payload} label="Copy scanner payload" />
          </div>
          <p className="break-all font-mono text-[12px] leading-5 text-ink-muted">{payload}</p>
        </div>

        {confirming ? (
          <div className="mt-4 w-full rounded-field bg-overdue-bg px-4 py-3.5">
            <p className="text-[13px] font-semibold text-overdue">Regenerate this room&apos;s QR code?</p>
            <p className="mt-1 text-[13px] leading-5 text-overdue">
              The current printed card stops working immediately. Print the new card and replace it after regenerating.
            </p>
            {regenerate.isError ? (
              <div className="mt-3">
                <InlineError message={regenerate.error.message} />
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={regenerate.isPending} onClick={() => setConfirming(false)}>
                Keep current QR
              </Button>
              <Button size="sm" variant="danger" loading={regenerate.isPending} onClick={() => void handleRegenerate()}>
                Regenerate and replace
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

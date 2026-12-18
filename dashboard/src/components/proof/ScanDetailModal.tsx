import { CircleCheck, Circle, ImageOff } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { Modal } from '@/components/ui/Modal';
import { formatDateTime, formatServiceDate } from '@/lib/dates';
import { floorLabel } from '@/lib/format';
import type { ScanDTO } from '@/lib/types';

interface ScanDetailModalProps {
  scan: ScanDTO;
  timezone: string;
  onClose: () => void;
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] font-semibold text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-[14px] text-ink">{children}</dd>
    </div>
  );
}

export function ScanDetailModal({ scan, timezone, onClose }: ScanDetailModalProps) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const doneCount = scan.checklist.filter((item) => item.done).length;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={scan.room.name}
      description={`${floorLabel(scan.room.floor)}, cleaned by ${scan.staff?.name ?? 'Unknown staff'}`}
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 rounded-field bg-canvas p-4 sm:grid-cols-2">
          <DetailRow label="Scanned at">{formatDateTime(scan.scanned_at, timezone)}</DetailRow>
          <DetailRow label="Synced at">{formatDateTime(scan.synced_at, timezone)}</DetailRow>
          <DetailRow label="Service date">{formatServiceDate(scan.service_date)}</DetailRow>
          <DetailRow label="Staff email">{scan.staff?.email ?? 'Not available'}</DetailRow>
        </dl>

        <section>
          <h3 className="text-[14px] font-bold text-ink">
            Checklist
            {scan.checklist.length > 0 ? (
              <span className="ml-1.5 text-[13px] font-medium text-ink-muted">
                {doneCount} of {scan.checklist.length} done
              </span>
            ) : null}
          </h3>
          {scan.checklist.length === 0 ? (
            <p className="mt-1.5 text-[13px] text-ink-muted">No checklist items were recorded for this cleaning.</p>
          ) : (
            <ul className="mt-2.5 flex flex-col gap-2">
              {scan.checklist.map((item, index) => (
                <li key={`${index}-${item.item}`} className="flex items-start gap-2.5 text-[14px]">
                  {item.done ? (
                    <CircleCheck size={17} strokeWidth={2} className="mt-0.5 shrink-0 text-done" aria-hidden="true" />
                  ) : (
                    <Circle size={17} strokeWidth={1.75} className="mt-0.5 shrink-0 text-ink-faint" aria-hidden="true" />
                  )}
                  <span className={item.done ? 'text-ink' : 'text-ink-muted'}>
                    {item.item}
                    <span className="sr-only">{item.done ? ' (done)' : ' (not done)'}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="text-[14px] font-bold text-ink">Proof photo</h3>
          {scan.photo_signed_url && !photoFailed ? (
            <>
              <a
                href={scan.photo_signed_url}
                target="_blank"
                rel="noreferrer"
                className="mt-2.5 block overflow-hidden rounded-[16px] border border-hairline bg-canvas"
              >
                <img
                  src={scan.photo_signed_url}
                  alt={`Proof photo for ${scan.room.name}`}
                  onError={() => setPhotoFailed(true)}
                  className="max-h-[340px] w-full object-contain"
                />
              </a>
              <p className="mt-2 text-[12px] text-ink-muted">
                Opens the full photo in a new tab. The signed link is short-lived; refresh the proof trail if it expires.
              </p>
            </>
          ) : (
            <div className="mt-2.5 flex items-center gap-2.5 rounded-field bg-canvas px-3.5 py-3 text-[13px] text-ink-muted">
              <ImageOff size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
              {photoFailed
                ? 'The proof photo link expired. Refresh the proof trail to load a fresh link.'
                : 'No proof photo was attached to this cleaning.'}
            </div>
          )}
        </section>

        <section>
          <h3 className="text-[14px] font-bold text-ink">Audit trail</h3>
          <div className="mt-2.5 flex flex-col gap-3 rounded-field bg-canvas p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12px] font-semibold text-ink-muted">Scan ID</p>
                <CopyButton value={scan.id} label="Copy scan ID" />
              </div>
              <p className="break-all font-mono text-[12px] leading-5 text-ink">{scan.id}</p>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12px] font-semibold text-ink-muted">Audit hash</p>
                {scan.audit_hash ? <CopyButton value={scan.audit_hash} label="Copy audit hash" /> : null}
              </div>
              {scan.audit_hash ? (
                <p className="break-all font-mono text-[12px] leading-5 text-ink">{scan.audit_hash}</p>
              ) : (
                <p className="text-[13px] text-ink-muted">No audit entry is linked to this scan.</p>
              )}
            </div>
          </div>
        </section>
      </div>
    </Modal>
  );
}

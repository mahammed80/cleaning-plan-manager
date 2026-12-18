import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { InlineError } from '@/components/ui/States';
import type { RoomPatch } from '@/lib/api';
import { floorLabel } from '@/lib/format';
import { useCreateRoom, useUpdateRoom } from '@/lib/queries';
import type { RoomDTO } from '@/lib/types';

interface RoomFormModalProps {
  /** null creates a new room; otherwise edits this room. */
  room: RoomDTO | null;
  onClose: () => void;
  onCreated?: (room: RoomDTO) => void;
}

export function RoomFormModal({ room, onClose, onCreated }: RoomFormModalProps) {
  const createRoom = useCreateRoom();
  const updateRoom = useUpdateRoom();
  const busy = createRoom.isPending || updateRoom.isPending;

  const [name, setName] = useState(room?.name ?? '');
  const [floor, setFloor] = useState(room ? String(room.floor) : '1');
  const [isActive, setIsActive] = useState(room?.is_active ?? true);
  const [nameError, setNameError] = useState<string | null>(null);
  const [floorError, setFloorError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = name.trim();
    const nextNameError = !cleanName
      ? 'Enter a room name.'
      : cleanName.length < 2
        ? 'Room name must be at least 2 characters.'
        : cleanName.length > 80
          ? 'Room name must be at most 80 characters.'
          : null;
    const floorNumber = Number(floor);
    const nextFloorError =
      floor.trim() === '' || !Number.isInteger(floorNumber) || floorNumber < 0 || floorNumber > 200
        ? 'Enter a whole floor number between 0 and 200.'
        : null;
    setNameError(nextNameError);
    setFloorError(nextFloorError);
    setFormError(null);
    if (nextNameError || nextFloorError) return;

    try {
      if (room) {
        const patch: RoomPatch = {};
        if (cleanName !== room.name) patch.name = cleanName;
        if (floorNumber !== room.floor) patch.floor = floorNumber;
        if (isActive !== room.is_active) patch.is_active = isActive;
        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }
        await updateRoom.mutateAsync({ roomId: room.id, patch });
        toast.success('Room updated', { description: `${cleanName} on ${floorLabel(floorNumber)}.` });
      } else {
        const result = await createRoom.mutateAsync({ name: cleanName, floor: floorNumber });
        toast.success('Room created', {
          description: `${result.room.name} on ${floorLabel(result.room.floor)}. Add a schedule to assign it.`,
        });
        onCreated?.(result.room);
        return;
      }
      onClose();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save the room.');
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={room ? 'Edit room' : 'New room'}
      description={
        room
          ? `Update the name, floor or active state of ${room.name}.`
          : 'A unique QR code is generated automatically for every new room.'
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="room-form" loading={busy}>
            {room ? 'Save changes' : 'Create room'}
          </Button>
        </>
      }
    >
      <form id="room-form" onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4" noValidate>
        {formError ? <InlineError message={formError} /> : null}

        <Field label="Room name" htmlFor="room-name" error={nameError}>
          <TextInput
            id="room-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (nameError) setNameError(null);
            }}
            placeholder="e.g. Meeting Room 2B"
            maxLength={80}
            error={Boolean(nameError)}
            disabled={busy}
            data-autofocus
          />
        </Field>

        <Field label="Floor" htmlFor="room-floor" error={floorError} className="sm:max-w-[180px]">
          <TextInput
            id="room-floor"
            type="number"
            inputMode="numeric"
            min={0}
            max={200}
            step={1}
            value={floor}
            onChange={(event) => {
              setFloor(event.target.value);
              if (floorError) setFloorError(null);
            }}
            error={Boolean(floorError)}
            disabled={busy}
          />
        </Field>

        {room ? (
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
              disabled={busy}
              className="mt-0.5 h-4 w-4 accent-accent"
            />
            <span>
              <span className="block text-[13px] font-semibold text-ink">Active room</span>
              <span className="block text-[12px] leading-5 text-ink-muted">
                Inactive rooms disappear from the staff app and cannot be scheduled or scanned. Past scans stay in the
                proof trail.
              </span>
            </span>
          </label>
        ) : null}
      </form>
    </Modal>
  );
}

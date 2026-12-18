import { FilterX } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field, SelectInput, TextInput } from '@/components/ui/Field';
import { floorLabel } from '@/lib/format';
import { useRooms, useStaff } from '@/lib/queries';

export interface ProofFilterValues {
  roomId: string;
  staffId: string;
  from: string;
  to: string;
}

interface ProofFiltersProps {
  values: ProofFilterValues;
  onChange: (patch: Partial<ProofFilterValues>) => void;
  onReset: () => void;
  hasActiveFilters: boolean;
  showOnlyOverdue?: boolean;
  onlyOverdue?: boolean;
  onOnlyOverdueChange?: (value: boolean) => void;
}

export function ProofFilters({
  values,
  onChange,
  onReset,
  hasActiveFilters,
  showOnlyOverdue = false,
  onlyOverdue = false,
  onOnlyOverdueChange,
}: ProofFiltersProps) {
  const roomsQuery = useRooms();
  const staffQuery = useStaff();

  const rooms = roomsQuery.data ?? [];
  const floors = [...new Set(rooms.map((room) => room.floor))].sort((a, b) => a - b);

  return (
    <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:flex xl:flex-wrap xl:items-end">
      <Field label="Room" htmlFor="filter-room" className="col-span-2 sm:col-span-1 xl:w-56">
        <SelectInput id="filter-room" value={values.roomId} onChange={(event) => onChange({ roomId: event.target.value })}>
          <option value="">All rooms</option>
          {floors.map((floor) => (
            <optgroup key={floor} label={floorLabel(floor)}>
              {rooms
                .filter((room) => room.floor === floor)
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name}
                    {room.is_active ? '' : ' (inactive)'}
                  </option>
                ))}
            </optgroup>
          ))}
        </SelectInput>
      </Field>

      <Field label="Staff" htmlFor="filter-staff" className="col-span-2 sm:col-span-1 xl:w-56">
        <SelectInput id="filter-staff" value={values.staffId} onChange={(event) => onChange({ staffId: event.target.value })}>
          <option value="">All staff</option>
          {(staffQuery.data ?? []).map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </SelectInput>
      </Field>

      <Field label="From" htmlFor="filter-from" className="xl:w-40">
        <TextInput
          id="filter-from"
          type="date"
          value={values.from}
          max={values.to || undefined}
          onChange={(event) => onChange({ from: event.target.value })}
        />
      </Field>

      <Field label="To" htmlFor="filter-to" className="xl:w-40">
        <TextInput
          id="filter-to"
          type="date"
          value={values.to}
          min={values.from || undefined}
          onChange={(event) => onChange({ to: event.target.value })}
        />
      </Field>

      {showOnlyOverdue ? (
        <label className="col-span-2 flex h-11 items-center gap-2 text-[13px] font-semibold text-ink sm:col-span-1 xl:pl-1">
          <input
            type="checkbox"
            checked={onlyOverdue}
            onChange={(event) => onOnlyOverdueChange?.(event.target.checked)}
            className="h-4 w-4 accent-accent"
          />
          Only overdue
        </label>
      ) : null}

      {hasActiveFilters ? (
        <Button variant="ghost" icon={FilterX} onClick={onReset} className="col-span-2 justify-self-start sm:col-span-1">
          Reset filters
        </Button>
      ) : null}
    </div>
  );
}

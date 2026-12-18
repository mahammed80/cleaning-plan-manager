import {
  CalendarClock,
  CalendarPlus,
  DoorOpen,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Search,
  SearchX,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { usePrintRooms } from '@/components/layout/AppShell';
import { PageHeader } from '@/components/layout/PageHeader';
import { QrModal } from '@/components/rooms/QrModal';
import { RoomFormModal } from '@/components/rooms/RoomFormModal';
import { ScheduleModal } from '@/components/rooms/ScheduleModal';
import { Button, IconButton } from '@/components/ui/Button';
import { SelectInput, TextInput } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusChip } from '@/components/ui/StatusChip';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { formatFrequency, formatWindow } from '@/lib/dates';
import { cn, floorLabel, pluralize } from '@/lib/format';
import { useRooms } from '@/lib/queries';
import type { RoomDTO } from '@/lib/types';

type StatusFilter = 'all' | 'active' | 'inactive';

const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

function sortRooms(rooms: RoomDTO[]): RoomDTO[] {
  return [...rooms].sort((a, b) => a.floor - b.floor || a.name.localeCompare(b.name));
}

function ScheduleSummary({ room }: { room: RoomDTO }) {
  const schedule = room.active_schedule;
  if (!schedule) {
    return <p className="text-[13px] text-ink-faint">No active schedule</p>;
  }
  return (
    <>
      <p className="text-[14px] font-medium text-ink">{schedule.assignee?.name ?? 'Unassigned staff'}</p>
      <p className="mt-0.5 text-[13px] text-ink-muted">
        {formatFrequency(schedule.frequency, schedule.days_of_week)}, {formatWindow(schedule.window_start, schedule.window_end)}
      </p>
    </>
  );
}

function RoomsSkeleton() {
  return (
    <div aria-label="Loading rooms" role="status">
      <div className="flex items-center gap-6 border-b border-hairline px-5 py-3">
        <Skeleton className="h-3.5 w-16" />
        <Skeleton className="hidden h-3.5 w-24 md:block" />
        <Skeleton className="hidden h-3.5 w-24 md:block" />
      </div>
      {[0, 1, 2, 3, 4].map((index) => (
        <div key={index} className="flex items-center gap-6 border-b border-hairline px-5 py-4 last:border-b-0">
          <div className="flex-1">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="mt-2 h-3.5 w-1/3" />
          </div>
          <div className="hidden flex-1 md:block">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="mt-2 h-3.5 w-1/2" />
          </div>
          <Skeleton className="h-6 w-16 rounded-chip" />
          <Skeleton className="h-8 w-24" />
        </div>
      ))}
    </div>
  );
}

export function RoomsPage() {
  const roomsQuery = useRooms();
  const printRooms = usePrintRooms();

  const [search, setSearch] = useState('');
  const [floorFilter, setFloorFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [formModal, setFormModal] = useState<{ roomId: string | null } | null>(null);
  const [scheduleRoomId, setScheduleRoomId] = useState<string | null>(null);
  const [qrRoomId, setQrRoomId] = useState<string | null>(null);

  const rooms = useMemo(() => roomsQuery.data ?? [], [roomsQuery.data]);
  const floors = useMemo(() => [...new Set(rooms.map((room) => room.floor))].sort((a, b) => a - b), [rooms]);
  const activeRooms = useMemo(() => sortRooms(rooms.filter((room) => room.is_active)), [rooms]);

  const query = search.trim().toLowerCase();
  const baseFiltered = rooms.filter((room) => {
    if (floorFilter !== 'all' && room.floor !== Number(floorFilter)) return false;
    if (!query) return true;
    const haystack = [room.name, `floor ${room.floor}`, room.active_schedule?.assignee?.name ?? '']
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });
  const counts: Record<StatusFilter, number> = {
    all: baseFiltered.length,
    active: baseFiltered.filter((room) => room.is_active).length,
    inactive: baseFiltered.filter((room) => !room.is_active).length,
  };
  const filteredRooms = sortRooms(
    baseFiltered.filter((room) => {
      if (statusFilter === 'active') return room.is_active;
      if (statusFilter === 'inactive') return !room.is_active;
      return true;
    }),
  );

  const formRoom = formModal?.roomId ? (rooms.find((room) => room.id === formModal.roomId) ?? null) : null;
  const scheduleRoom = scheduleRoomId ? (rooms.find((room) => room.id === scheduleRoomId) ?? null) : null;
  const qrRoom = qrRoomId ? (rooms.find((room) => room.id === qrRoomId) ?? null) : null;

  const clearFilters = () => {
    setSearch('');
    setFloorFilter('all');
    setStatusFilter('all');
  };

  const activeCount = rooms.filter((room) => room.is_active).length;
  const description =
    rooms.length > 0
      ? `${pluralize(rooms.length, 'room')} on ${pluralize(floors.length, 'floor')}, ${activeCount} active. Create rooms, assign schedules and print QR cards.`
      : 'Create rooms, assign schedules and print QR cards.';

  return (
    <>
      <PageHeader
        title="Rooms & schedules"
        description={description}
        actions={
          <>
            <Button
              variant="outline"
              icon={Printer}
              disabled={activeRooms.length === 0}
              onClick={() => printRooms(activeRooms)}
            >
              Print all QR cards
            </Button>
            <Button icon={Plus} onClick={() => setFormModal({ roomId: null })}>
              New room
            </Button>
          </>
        }
      />

      <div className="mt-6 flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
        <div className="relative w-full md:max-w-xs">
          <Search
            size={16}
            strokeWidth={2}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <TextInput
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search rooms or staff"
            aria-label="Search rooms or staff"
            className="pl-10"
          />
        </div>
        <SelectInput
          value={floorFilter}
          onChange={(event) => setFloorFilter(event.target.value)}
          aria-label="Filter by floor"
          className="w-full md:w-44"
        >
          <option value="all">All floors</option>
          {floors.map((floor) => (
            <option key={floor} value={String(floor)}>
              {floorLabel(floor)}
            </option>
          ))}
        </SelectInput>
        <div role="group" aria-label="Filter by status" className="inline-flex w-fit rounded-field bg-surface-muted p-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              aria-pressed={statusFilter === tab.value}
              onClick={() => setStatusFilter(tab.value)}
              className={cn(
                'h-9 rounded-[11px] px-3.5 text-[13px] font-semibold transition-colors duration-150',
                statusFilter === tab.value ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink',
              )}
            >
              {tab.label}
              <span className="ml-1.5 text-ink-faint">{counts[tab.value]}</span>
            </button>
          ))}
        </div>
        {rooms.length > 0 ? (
          <p className="text-[13px] text-ink-muted md:ml-auto">
            Showing {filteredRooms.length} of {rooms.length} rooms
          </p>
        ) : null}
      </div>

      <div className="mt-4 overflow-hidden rounded-card bg-surface">
        {roomsQuery.isPending ? (
          <RoomsSkeleton />
        ) : roomsQuery.isError ? (
          <ErrorState message={roomsQuery.error.message} onRetry={() => void roomsQuery.refetch()} />
        ) : rooms.length === 0 ? (
          <EmptyState
            icon={DoorOpen}
            title="No rooms yet"
            message="Create the first room to generate its QR code and assign a schedule."
            action={
              <Button icon={Plus} size="sm" onClick={() => setFormModal({ roomId: null })}>
                New room
              </Button>
            }
          />
        ) : filteredRooms.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No rooms match"
            message="Try a different name, floor or status."
            action={
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <>
            <div className="hidden xl:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-hairline text-[12px] font-semibold text-ink-muted">
                    <th scope="col" className="px-5 py-3 font-semibold">
                      Room
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Schedule
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      QR token
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-5 py-3 text-right font-semibold">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRooms.map((room) => (
                    <tr key={room.id} className="border-b border-hairline transition-colors last:border-b-0 hover:bg-canvas">
                      <th scope="row" className="px-5 py-4 font-normal">
                        <p className="text-[14px] font-semibold text-ink">{room.name}</p>
                        <p className="mt-0.5 text-[13px] text-ink-muted">{floorLabel(room.floor)}</p>
                      </th>
                      <td className="px-4 py-4">
                        <ScheduleSummary room={room} />
                      </td>
                      <td className="px-4 py-4">
                        <span className="font-mono text-[12px] text-ink-muted">{room.qr_token.slice(0, 10)}…</span>
                      </td>
                      <td className="px-4 py-4">
                        <StatusChip
                          tone={room.is_active ? 'done' : 'neutral'}
                          label={room.is_active ? 'Active' : 'Inactive'}
                          dot
                        />
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-0.5">
                          <IconButton
                            label={`Show QR code for ${room.name}`}
                            icon={QrCode}
                            onClick={() => setQrRoomId(room.id)}
                          />
                          {room.active_schedule ? (
                            <IconButton
                              label={`Edit schedule for ${room.name}`}
                              icon={CalendarClock}
                              onClick={() => setScheduleRoomId(room.id)}
                            />
                          ) : (
                            <IconButton
                              label={`Add schedule for ${room.name}`}
                              icon={CalendarPlus}
                              onClick={() => setScheduleRoomId(room.id)}
                            />
                          )}
                          <IconButton
                            label={`Edit ${room.name}`}
                            icon={Pencil}
                            onClick={() => setFormModal({ roomId: room.id })}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-hairline xl:hidden">
              {filteredRooms.map((room) => (
                <li key={room.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold text-ink">{room.name}</p>
                      <p className="text-[13px] text-ink-muted">{floorLabel(room.floor)}</p>
                    </div>
                    <StatusChip
                      tone={room.is_active ? 'done' : 'neutral'}
                      label={room.is_active ? 'Active' : 'Inactive'}
                      dot
                    />
                  </div>
                  <div className="mt-3">
                    <ScheduleSummary room={room} />
                  </div>
                  <div className="mt-3.5 flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" icon={QrCode} onClick={() => setQrRoomId(room.id)}>
                      QR code
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      icon={room.active_schedule ? CalendarClock : CalendarPlus}
                      onClick={() => setScheduleRoomId(room.id)}
                    >
                      {room.active_schedule ? 'Edit schedule' : 'Add schedule'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      icon={Pencil}
                      onClick={() => setFormModal({ roomId: room.id })}
                    >
                      Edit
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {formModal && (formModal.roomId === null || formRoom) ? (
        <RoomFormModal
          key={formModal.roomId ?? 'new'}
          room={formRoom}
          onClose={() => setFormModal(null)}
          onCreated={(room) => {
            setFormModal(null);
            setScheduleRoomId(room.id);
          }}
        />
      ) : null}
      {scheduleRoom ? (
        <ScheduleModal key={scheduleRoom.id} room={scheduleRoom} onClose={() => setScheduleRoomId(null)} />
      ) : null}
      {qrRoom ? <QrModal key={qrRoom.id} room={qrRoom} onClose={() => setQrRoomId(null)} /> : null}
    </>
  );
}

import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Field, SelectInput, TextInput } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { InlineError } from '@/components/ui/States';
import { WEEKDAYS, formatFrequency, formatWindow } from '@/lib/dates';
import { cn } from '@/lib/format';
import { useCreateSchedule, useStaff, useUpdateSchedule } from '@/lib/queries';
import type { RoomDTO, ScheduleFrequency } from '@/lib/types';

interface ScheduleModalProps {
  room: RoomDTO;
  onClose: () => void;
}

export function ScheduleModal({ room, onClose }: ScheduleModalProps) {
  const schedule = room.active_schedule;
  const staff = useStaff();
  const createSchedule = useCreateSchedule();
  const updateSchedule = useUpdateSchedule();
  const saving = createSchedule.isPending || updateSchedule.isPending;

  const [assignedTo, setAssignedTo] = useState(schedule?.assigned_to ?? '');
  const [frequency, setFrequency] = useState<ScheduleFrequency>(schedule?.frequency ?? 'daily');
  const [days, setDays] = useState<number[]>(
    schedule?.frequency === 'weekly' ? schedule.days_of_week : [0, 1, 2, 3, 4],
  );
  const [windowStart, setWindowStart] = useState(schedule ? schedule.window_start.slice(0, 5) : '08:00');
  const [windowEnd, setWindowEnd] = useState(schedule ? schedule.window_end.slice(0, 5) : '10:00');
  const [staffError, setStaffError] = useState<string | null>(null);
  const [daysError, setDaysError] = useState<string | null>(null);
  const [windowError, setWindowError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmingDeactivate, setConfirmingDeactivate] = useState(false);
  const [deactivating, setDeactivating] = useState(false);

  const blockedByInactiveRoom = !room.is_active && !schedule;

  const toggleDay = (day: number) => {
    setDays((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort((a, b) => a - b),
    );
    if (daysError) setDaysError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextStaffError = assignedTo ? null : 'Select the staff member who cleans this room.';
    const nextDaysError = frequency === 'weekly' && days.length === 0 ? 'Pick at least one day of the week.' : null;
    const nextWindowError =
      !windowStart || !windowEnd
        ? 'Enter both the start and end of the time window.'
        : windowStart >= windowEnd
          ? 'Window end must be after window start.'
          : null;
    setStaffError(nextStaffError);
    setDaysError(nextDaysError);
    setWindowError(nextWindowError);
    setFormError(null);
    if (nextStaffError || nextDaysError || nextWindowError) return;

    const sortedDays = [...days].sort((a, b) => a - b);
    try {
      if (schedule) {
        await updateSchedule.mutateAsync({
          scheduleId: schedule.id,
          patch: {
            assigned_to: assignedTo,
            frequency,
            ...(frequency === 'weekly' ? { days_of_week: sortedDays } : {}),
            window_start: windowStart,
            window_end: windowEnd,
          },
        });
      } else {
        await createSchedule.mutateAsync({
          roomId: room.id,
          input: {
            assigned_to: assignedTo,
            frequency,
            ...(frequency === 'weekly' ? { days_of_week: sortedDays } : {}),
            window_start: windowStart,
            window_end: windowEnd,
          },
        });
      }
      const staffName = staff.data?.find((member) => member.id === assignedTo)?.name ?? 'the assigned staff member';
      toast.success('Schedule saved', {
        description: `${room.name}: ${staffName}, ${formatFrequency(frequency, frequency === 'weekly' ? sortedDays : [])}, ${formatWindow(windowStart, windowEnd)}.`,
      });
      onClose();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save the schedule.');
    }
  };

  const handleDeactivate = async () => {
    if (!schedule) return;
    setFormError(null);
    setDeactivating(true);
    try {
      await updateSchedule.mutateAsync({ scheduleId: schedule.id, patch: { is_active: false } });
      toast.success('Schedule deactivated', {
        description: `${room.name} no longer appears on any staff member's list.`,
      });
      onClose();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not deactivate the schedule.');
      setConfirmingDeactivate(false);
    } finally {
      setDeactivating(false);
    }
  };

  const busy = saving || deactivating;

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={schedule ? 'Edit schedule' : 'Add schedule'}
      description={
        schedule
          ? `${room.name} is cleaned ${formatFrequency(schedule.frequency, schedule.days_of_week).toLowerCase()} in the window ${formatWindow(schedule.window_start, schedule.window_end)}.`
          : `Assign ${room.name} to a staff member with a cleaning window.`
      }
      footer={
        confirmingDeactivate ? undefined : (
          <>
            {schedule ? (
              <div className="sm:mr-auto">
                <Button variant="danger" disabled={busy} onClick={() => setConfirmingDeactivate(true)}>
                  Deactivate schedule
                </Button>
              </div>
            ) : null}
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="schedule-form" loading={saving} disabled={blockedByInactiveRoom}>
              {schedule ? 'Save changes' : 'Add schedule'}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-4">
        {formError ? <InlineError message={formError} /> : null}

        {blockedByInactiveRoom ? (
          <InlineError message="This room is inactive. Reactivate it from Edit room before adding a schedule." />
        ) : null}

        {confirmingDeactivate ? (
          <div className="rounded-field bg-overdue-bg px-4 py-3.5">
            <p className="text-[13px] font-semibold text-overdue">Deactivate this schedule?</p>
            <p className="mt-1 text-[13px] leading-5 text-overdue">
              {room.name} disappears from the assigned staff member&apos;s list. Past scans stay in the proof trail.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={deactivating} onClick={() => setConfirmingDeactivate(false)}>
                Keep schedule
              </Button>
              <Button size="sm" variant="danger" loading={deactivating} onClick={() => void handleDeactivate()}>
                Deactivate schedule
              </Button>
            </div>
          </div>
        ) : null}

        <form id="schedule-form" onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4" noValidate>
          <Field label="Assigned staff" htmlFor="schedule-staff" error={staffError}>
            <SelectInput
              id="schedule-staff"
              value={assignedTo}
              onChange={(event) => {
                setAssignedTo(event.target.value);
                if (staffError) setStaffError(null);
              }}
              error={Boolean(staffError)}
              disabled={busy || staff.isPending}
            >
              <option value="" disabled>
                {staff.isPending ? 'Loading staff…' : 'Select a staff member'}
              </option>
              {(staff.data ?? []).map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name} ({member.email})
                </option>
              ))}
            </SelectInput>
          </Field>

          <div className="flex flex-col gap-1.5">
            <span id="frequency-label" className="text-[13px] font-semibold text-ink">
              Frequency
            </span>
            <div
              role="group"
              aria-labelledby="frequency-label"
              className="inline-flex w-fit rounded-field bg-surface-muted p-1"
            >
              {(['daily', 'weekly'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={frequency === option}
                  disabled={busy}
                  onClick={() => setFrequency(option)}
                  className={cn(
                    'h-9 rounded-[11px] px-4 text-[13px] font-semibold capitalize transition-colors duration-150 disabled:opacity-60',
                    frequency === option ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink',
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          {frequency === 'weekly' ? (
            <div className="flex flex-col gap-1.5">
              <span id="days-label" className="text-[13px] font-semibold text-ink">
                Days of the week
              </span>
              <div role="group" aria-labelledby="days-label" className="grid grid-cols-7 gap-1.5">
                {WEEKDAYS.map((day) => {
                  const selected = days.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      aria-pressed={selected}
                      disabled={busy}
                      onClick={() => toggleDay(day.value)}
                      className={cn(
                        'h-10 rounded-field text-[13px] font-semibold transition-colors duration-150 disabled:opacity-60',
                        selected
                          ? 'bg-accent text-on-accent'
                          : 'border border-hairline bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink',
                      )}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
              {daysError ? (
                <p role="alert" className="text-[12px] font-medium text-overdue">
                  {daysError}
                </p>
              ) : (
                <p className="text-[12px] text-ink-muted">Runs on the selected weekdays, in the backend timezone.</p>
              )}
            </div>
          ) : (
            <p className="text-[12px] text-ink-muted">
              Daily schedules run every day, including weekends.
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Window start" htmlFor="schedule-start" error={windowError}>
              <TextInput
                id="schedule-start"
                type="time"
                value={windowStart}
                onChange={(event) => {
                  setWindowStart(event.target.value);
                  if (windowError) setWindowError(null);
                }}
                error={Boolean(windowError)}
                disabled={busy}
              />
            </Field>
            <Field label="Window end" htmlFor="schedule-end">
              <TextInput
                id="schedule-end"
                type="time"
                value={windowEnd}
                onChange={(event) => {
                  setWindowEnd(event.target.value);
                  if (windowError) setWindowError(null);
                }}
                error={Boolean(windowError)}
                disabled={busy}
              />
            </Field>
          </div>
          <p className="-mt-2 text-[12px] text-ink-muted">
            A room is marked overdue when no scan arrives before the window end.
          </p>
        </form>
      </div>
    </Modal>
  );
}

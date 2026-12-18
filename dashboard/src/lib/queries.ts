import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/store/auth';
import {
  api,
  type OverdueFilters,
  type RoomPatch,
  type ScanListFilters,
  type ScheduleInput,
  type SchedulePatch,
} from './api';
import { DEFAULT_TIMEZONE, todayInTimezone } from './dates';

function useToken(): string {
  const { token } = useAuth();
  if (!token) throw new Error('Not authenticated');
  return token;
}

function useInvalidateOps() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    void queryClient.invalidateQueries({ queryKey: ['reports'] });
    void queryClient.invalidateQueries({ queryKey: ['scans'] });
  };
}

export function useRooms() {
  const token = useToken();
  return useQuery({
    queryKey: ['rooms'],
    queryFn: () => api.rooms(token).then((response) => response.data),
    staleTime: 15_000,
  });
}

export function useStaff() {
  const token = useToken();
  return useQuery({
    queryKey: ['staff'],
    queryFn: () => api.staff(token).then((response) => response.data),
    staleTime: 60_000,
  });
}

/** Today's schedule occurrences in the backend timezone (no date params → defaults to today). */
export function useTodayReport() {
  const token = useToken();
  return useQuery({
    queryKey: ['reports', 'overdue', 'today'],
    queryFn: () => api.overdue(token, {}),
    staleTime: 10_000,
    refetchInterval: 60_000,
  });
}

/** Today's date + timezone as the backend defines them. */
export function useAppContext(): { today: string; timezone: string } {
  const report = useTodayReport();
  const timezone = report.data?.range.timezone ?? DEFAULT_TIMEZONE;
  const today = report.data?.range.from ?? todayInTimezone(DEFAULT_TIMEZONE);
  return { today, timezone };
}

export function useTodayScans(today: string | undefined) {
  const token = useToken();
  return useQuery({
    queryKey: ['scans', 'today', today],
    queryFn: () => api.scans(token, { from: today, to: today, page: 1, limit: 5 }),
    enabled: Boolean(today),
    staleTime: 10_000,
    refetchInterval: 60_000,
  });
}

export function useScans(filters: ScanListFilters, enabled = true) {
  const token = useToken();
  return useQuery({
    queryKey: ['scans', filters],
    queryFn: () => api.scans(token, filters),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useOverdueReport(filters: OverdueFilters, enabled = true) {
  const token = useToken();
  return useQuery({
    queryKey: ['reports', 'overdue', filters],
    queryFn: () => api.overdue(token, filters),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAuditVerification(enabled: boolean) {
  const token = useToken();
  return useQuery({
    queryKey: ['audit', 'verify'],
    queryFn: () => api.verifyAudit(token),
    enabled,
    staleTime: 0,
    retry: false,
  });
}

// ---- Mutations -------------------------------------------------------------

export function useCreateRoom() {
  const token = useToken();
  const invalidate = useInvalidateOps();
  return useMutation({
    mutationFn: (input: { name: string; floor: number }) => api.createRoom(token, input),
    onSuccess: invalidate,
  });
}

export function useUpdateRoom() {
  const token = useToken();
  const invalidate = useInvalidateOps();
  return useMutation({
    mutationFn: ({ roomId, patch }: { roomId: string; patch: RoomPatch }) => api.updateRoom(token, roomId, patch),
    onSuccess: invalidate,
  });
}

export function useCreateSchedule() {
  const token = useToken();
  const invalidate = useInvalidateOps();
  return useMutation({
    mutationFn: ({ roomId, input }: { roomId: string; input: ScheduleInput }) => api.createSchedule(token, roomId, input),
    onSuccess: invalidate,
  });
}

export function useUpdateSchedule() {
  const token = useToken();
  const invalidate = useInvalidateOps();
  return useMutation({
    mutationFn: ({ scheduleId, patch }: { scheduleId: string; patch: SchedulePatch }) =>
      api.updateSchedule(token, scheduleId, patch),
    onSuccess: invalidate,
  });
}

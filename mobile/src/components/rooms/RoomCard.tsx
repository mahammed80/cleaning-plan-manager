import { Feather } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import { StatusChip, type ChipTone } from '@/components/ui/StatusChip';
import type { RoomView } from '@/hooks/useTodayRooms';
import { floorLabel } from '@/lib/format';
import { formatWindowTime } from '@/lib/time';
import type { TodayStatus } from '@/lib/types';
import { colors } from '@/theme/tokens';

const STATUS_META: Record<TodayStatus, { label: string; tone: ChipTone }> = {
  done: { label: 'Done', tone: 'done' },
  due: { label: 'Due', tone: 'due' },
  overdue: { label: 'Overdue', tone: 'overdue' },
};

export function RoomCard({ room }: { room: RoomView }) {
  const meta = STATUS_META[room.status];

  return (
    <View className="flex-row items-center rounded-card bg-surface px-4 py-4">
      <View className="flex-1 pr-3">
        <Text className="font-hk-bold text-heading text-ink" numberOfLines={1}>
          {room.room.name}
        </Text>
        <View className="mt-1.5 flex-row items-center gap-2">
          <Text className="font-hk-medium text-small text-ink-muted">{floorLabel(room.room.floor)}</Text>
          <View className="h-3 w-px bg-hairline" />
          <Feather name="clock" size={13} color={colors.inkMuted} />
          <Text className="font-hk-medium text-small text-ink-muted">
            {formatWindowTime(room.schedule.window_start)} – {formatWindowTime(room.schedule.window_end)}
          </Text>
        </View>
      </View>
      <View className="items-end gap-1.5">
        <StatusChip tone={meta.tone} label={meta.label} showDot />
        {room.pendingScan ? (
          <StatusChip
            tone="pending"
            label="Pending sync"
            icon={<Feather name="cloud" size={12} color={colors.pending} />}
          />
        ) : null}
      </View>
    </View>
  );
}

export function RoomCardSkeleton() {
  return (
    <View className="flex-row items-center justify-between rounded-card bg-surface px-4 py-4">
      <View className="flex-1 gap-2.5">
        <View className="h-[18px] w-2/3 rounded-md bg-surface-muted" />
        <View className="h-3.5 w-1/2 rounded-md bg-surface-muted" />
      </View>
      <View className="h-6 w-16 rounded-chip bg-surface-muted" />
    </View>
  );
}

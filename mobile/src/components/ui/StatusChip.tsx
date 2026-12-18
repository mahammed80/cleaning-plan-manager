import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { colors } from '@/theme/tokens';

export type ChipTone = 'done' | 'due' | 'overdue' | 'pending' | 'neutral' | 'accent' | 'danger';

const TONE_CLASSES: Record<ChipTone, { container: string; text: string; dot: string }> = {
  done: { container: 'bg-done-bg', text: 'text-done', dot: colors.done },
  due: { container: 'bg-due-bg', text: 'text-due', dot: colors.due },
  overdue: { container: 'bg-overdue-bg', text: 'text-overdue', dot: colors.overdue },
  pending: { container: 'bg-pending-bg', text: 'text-pending', dot: colors.pending },
  neutral: { container: 'bg-surface-muted', text: 'text-ink-muted', dot: colors.inkMuted },
  accent: { container: 'bg-accent-soft', text: 'text-accent-ink', dot: colors.accentInk },
  danger: { container: 'bg-overdue-bg', text: 'text-overdue', dot: colors.overdue },
};

interface StatusChipProps {
  tone: ChipTone;
  label: string;
  icon?: ReactNode;
  showDot?: boolean;
}

/** Colour always carries status meaning only (done / due / overdue / pending sync). */
export function StatusChip({ tone, label, icon, showDot = false }: StatusChipProps) {
  const classes = TONE_CLASSES[tone];
  return (
    <View className={`flex-row items-center gap-1.5 self-start rounded-chip px-2.5 py-1 ${classes.container}`}>
      {icon ? (
        <View className="items-center justify-center">{icon}</View>
      ) : showDot ? (
        <View className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: classes.dot }} />
      ) : null}
      <Text className={`font-hk-semibold text-label ${classes.text}`}>{label}</Text>
    </View>
  );
}

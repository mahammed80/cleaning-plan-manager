import { Feather } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';
import { colors } from '@/theme/tokens';

type BannerTone = 'info' | 'pending' | 'danger' | 'success';

const TONES: Record<BannerTone, { container: string; text: string; icon: string }> = {
  info: { container: 'bg-accent-soft', text: 'text-accent-ink', icon: colors.accentInk },
  pending: { container: 'bg-pending-bg', text: 'text-pending', icon: colors.pending },
  danger: { container: 'bg-overdue-bg', text: 'text-overdue', icon: colors.overdue },
  success: { container: 'bg-done-bg', text: 'text-done', icon: colors.done },
};

interface BannerProps {
  tone: BannerTone;
  icon: keyof typeof Feather.glyphMap;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function Banner({ tone, icon, message, actionLabel, onAction }: BannerProps) {
  const palette = TONES[tone];
  return (
    <View className={`flex-row items-center gap-2.5 rounded-field px-3.5 py-3 ${palette.container}`}>
      <Feather name={icon} size={16} color={palette.icon} />
      <Text className={`flex-1 font-hk-medium text-small ${palette.text}`}>{message}</Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          hitSlop={8}
          className="rounded-lg px-2 py-1 active:bg-black/5"
        >
          <Text className={`font-hk-bold text-small ${palette.text}`}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

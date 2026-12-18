import { Feather } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import { colors } from '@/theme/tokens';
import { Button } from './Button';

interface EmptyStateProps {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ icon, title, message, actionLabel, onAction }: EmptyStateProps) {
  return (
    <View className="flex-1 items-center justify-center px-8 py-14">
      <View className="h-16 w-16 items-center justify-center rounded-full bg-surface">
        <Feather name={icon} size={26} color={colors.inkMuted} />
      </View>
      <Text className="mt-4 text-center font-hk-bold text-heading text-ink">{title}</Text>
      <Text className="mt-1.5 text-center font-hk text-body text-ink-muted">{message}</Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} variant="secondary" size="sm" fullWidth={false} onPress={onAction} style={{ marginTop: 20 }} />
      ) : null}
    </View>
  );
}

interface ErrorStateProps {
  title: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorState({ title, message, onRetry, retryLabel = 'Try again' }: ErrorStateProps) {
  return (
    <View className="flex-1 items-center justify-center px-8 py-14">
      <View className="h-16 w-16 items-center justify-center rounded-full bg-overdue-bg">
        <Feather name="alert-circle" size={26} color={colors.overdue} />
      </View>
      <Text className="mt-4 text-center font-hk-bold text-heading text-ink">{title}</Text>
      <Text className="mt-1.5 text-center font-hk text-body text-ink-muted">{message}</Text>
      {onRetry ? (
        <Button
          label={retryLabel}
          variant="secondary"
          size="sm"
          fullWidth={false}
          onPress={onRetry}
          style={{ marginTop: 20 }}
        />
      ) : null}
    </View>
  );
}

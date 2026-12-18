import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '@/theme/tokens';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'md' | 'sm';

interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

const CONTAINER: Record<ButtonVariant, string> = {
  primary: 'bg-accent active:bg-accent-pressed',
  secondary: 'bg-surface-muted active:bg-hairline',
  ghost: 'bg-transparent active:bg-surface-muted',
  danger: 'bg-overdue-bg active:bg-overdue-bg',
};

const LABEL: Record<ButtonVariant, string> = {
  primary: 'text-on-accent',
  secondary: 'text-ink',
  ghost: 'text-accent',
  danger: 'text-overdue',
};

const SPINNER: Record<ButtonVariant, string> = {
  primary: colors.onAccent,
  secondary: colors.ink,
  ghost: colors.accent,
  danger: colors.overdue,
};

export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  fullWidth = true,
  style,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || loading;
  const heightClass = size === 'md' ? 'h-[52px] px-5' : 'h-11 px-4';
  const textSize = size === 'md' ? 'text-subhead' : 'text-small';
  const weightClass = variant === 'primary' ? 'font-hk-bold' : 'font-hk-semibold';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      className={`flex-row items-center justify-center rounded-field ${heightClass} ${CONTAINER[variant]} ${fullWidth ? 'w-full' : 'self-start'} ${isDisabled && !loading ? 'opacity-50' : ''}`}
      style={style}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator size="small" color={SPINNER[variant]} />
      ) : (
        <View className="flex-row items-center justify-center gap-2">
          {icon ? <View className="items-center justify-center">{icon}</View> : null}
          <Text className={`${weightClass} ${textSize} ${LABEL[variant]}`}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

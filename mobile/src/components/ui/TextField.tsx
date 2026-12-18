import { forwardRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { colors } from '@/theme/tokens';

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string | null;
  hint?: string;
  rightSlot?: ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

type TextInputRef = ComponentRef<typeof TextInput>;

export const TextField = forwardRef<TextInputRef, TextFieldProps>(function TextField(
  { label, error, hint, rightSlot, containerStyle, onFocus, onBlur, editable = true, ...rest },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const borderClass = error ? 'border-overdue' : focused ? 'border-accent' : 'border-transparent';

  return (
    <View style={containerStyle}>
      <Text className="mb-1.5 font-hk-semibold text-small text-ink">{label}</Text>
      <View
        className={`h-[52px] flex-row items-center rounded-field border-[1.5px] bg-surface px-4 ${borderClass} ${editable ? '' : 'opacity-60'}`}
      >
        <TextInput
          ref={ref}
          className="flex-1 py-0 font-hk-medium text-body text-ink"
          placeholderTextColor={colors.inkFaint}
          selectionColor={colors.accent}
          editable={editable}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          {...rest}
        />
        {rightSlot ? <View className="ml-2 items-center justify-center">{rightSlot}</View> : null}
      </View>
      {error ? (
        <Text className="mt-1.5 font-hk-medium text-label text-overdue">{error}</Text>
      ) : hint ? (
        <Text className="mt-1.5 font-hk text-label text-ink-faint">{hint}</Text>
      ) : null}
    </View>
  );
});

/** Validates an email string the same way the backend does. */
export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

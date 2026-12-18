import { Feather } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import { colors } from '@/theme/tokens';

/** Compact wordmark used on the auth screens: a pine tile with a check, then the product name. */
export function BrandMark() {
  return (
    <View className="flex-row items-center gap-2.5">
      <View className="h-9 w-9 items-center justify-center rounded-[11px] bg-accent">
        <Feather name="check" size={19} color={colors.onAccent} />
      </View>
      <Text className="font-hk-bold text-heading text-ink">Cleaning Plan</Text>
    </View>
  );
}

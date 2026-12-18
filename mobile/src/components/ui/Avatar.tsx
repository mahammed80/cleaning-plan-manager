import { Text, View } from 'react-native';
import { initials } from '@/lib/format';

interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZES = {
  sm: { box: 'h-9 w-9', text: 'text-label' },
  md: { box: 'h-11 w-11', text: 'text-small' },
  lg: { box: 'h-16 w-16', text: 'text-title' },
} as const;

export function Avatar({ name, size = 'md' }: AvatarProps) {
  const sizing = SIZES[size];
  return (
    <View className={`${sizing.box} items-center justify-center rounded-full bg-accent`}>
      <Text className={`font-hk-bold text-on-accent ${sizing.text}`}>{initials(name)}</Text>
    </View>
  );
}

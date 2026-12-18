import { Feather } from '@expo/vector-icons';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/store/authStore';
import { useQueueStore } from '@/store/queueStore';
import { colors } from '@/theme/tokens';

const TAB_META: Record<string, { label: string; icon: keyof typeof Feather.glyphMap }> = {
  index: { label: 'Rooms', icon: 'grid' },
  scan: { label: 'Scan', icon: 'maximize' },
  history: { label: 'History', icon: 'clock' },
  profile: { label: 'Profile', icon: 'user' },
};

const SCAN_BUTTON_SHADOW = {
  shadowColor: colors.ink,
  shadowOpacity: 0.2,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 4 },
  elevation: 5,
};

/** Bottom tab bar with a raised Scan action in the centre. */
export function AppTabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const items = useQueueStore((s) => s.items);
  const pendingCount = items.filter((item) => item.ownerId === userId && item.state === 'pending').length;

  return (
    <View
      className="flex-row items-end border-t border-hairline bg-surface px-2 pt-2"
      style={{ paddingBottom: Math.max(insets.bottom, 10) }}
    >
      {state.routes.map((route, index) => {
        const meta = TAB_META[route.name];
        if (!meta) return null;
        const focused = state.index === index;

        const handlePress = () => {
          if (!focused) {
            navigateToTab(route.key);
          }
        };

        if (route.name === 'scan') {
          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityLabel="Scan a room QR code"
              accessibilityState={{ selected: focused }}
              onPress={handlePress}
              className="flex-1 items-center active:opacity-90"
              style={{ marginTop: -28 }}
            >
              <View
                className={`h-[58px] w-[58px] items-center justify-center rounded-full ${focused ? 'bg-accent-pressed' : 'bg-accent'}`}
                style={SCAN_BUTTON_SHADOW}
              >
                <Feather name="maximize" size={23} color={colors.onAccent} />
              </View>
              <Text
                className={`mt-1.5 font-hk-semibold text-micro ${focused ? 'text-accent-ink' : 'text-ink-muted'}`}
              >
                {meta.label}
              </Text>
            </Pressable>
          );
        }

        return (
          <Pressable
            key={route.key}
            accessibilityRole="button"
            accessibilityLabel={meta.label}
            accessibilityState={{ selected: focused }}
            onPress={handlePress}
            className="flex-1 items-center justify-center pb-1 pt-1.5 active:opacity-70"
          >
            <View>
              <Feather name={meta.icon} size={22} color={focused ? colors.accentInk : colors.inkFaint} />
              {route.name === 'history' && pendingCount > 0 ? (
                <View className="absolute -right-3 -top-1.5 min-w-[17px] items-center justify-center rounded-full bg-pending px-1">
                  <Text className="font-hk-bold text-[10px] leading-[15px] text-white">{pendingCount}</Text>
                </View>
              ) : null}
            </View>
            <Text
              className={`mt-1 font-hk-semibold text-micro ${focused ? 'text-accent-ink' : 'text-ink-muted'}`}
            >
              {meta.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

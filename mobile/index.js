// Entry point. On web only, switch react-native-web to class-based dark mode
// before expo-router / NativeWind load (the native app is unaffected and uses
// expo-router/entry directly). See _layout.tsx for the light-only theme.
if (typeof window !== 'undefined') {
  const { StyleSheet } = require('react-native');
  if (typeof StyleSheet.setFlag === 'function') {
    StyleSheet.setFlag('darkMode', 'class');
  }
}
require('expo-router/entry');

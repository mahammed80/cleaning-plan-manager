/**
 * Runtime mirror of the Tailwind palette in tailwind.config.js.
 * Use these values only where a JS prop needs a raw colour (camera chrome,
 * navigation theme, ActivityIndicator, native alerts); everything else uses
 * Tailwind classes so the design tokens live in one place.
 */
export const colors = {
  canvas: '#F3F1EC',
  surface: '#FBFAF7',
  surfaceMuted: '#EAE6DD',
  ink: '#1B2422',
  inkMuted: '#57615E',
  inkFaint: '#7F8884',
  hairline: '#DDD8CD',
  accent: '#0E5A4E',
  accentPressed: '#0A463D',
  accentSoft: '#DEEAE5',
  accentInk: '#0B4A40',
  onAccent: '#FBFAF7',
  done: '#1F6B4F',
  doneBg: '#DDEDE4',
  due: '#8A5A12',
  dueBg: '#F5E8D0',
  overdue: '#A33A2B',
  overdueBg: '#F7E1DC',
  pending: '#3C5675',
  pendingBg: '#E1E8F0',
} as const;

export const fonts = {
  regular: 'HankenGrotesk_400Regular',
  medium: 'HankenGrotesk_500Medium',
  semibold: 'HankenGrotesk_600SemiBold',
  bold: 'HankenGrotesk_700Bold',
  extrabold: 'HankenGrotesk_800ExtraBold',
} as const;

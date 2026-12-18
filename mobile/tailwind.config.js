/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  // The app is light-only; 'class' keeps NativeWind's web runtime from forcing media dark mode.
  darkMode: 'class',
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        // Calm, clinical warmth: warm paper canvas, paper-white surfaces, deep pine accent.
        canvas: '#F3F1EC',
        surface: '#FBFAF7',
        'surface-muted': '#EAE6DD',
        ink: '#1B2422',
        'ink-muted': '#57615E',
        'ink-faint': '#7F8884',
        hairline: '#DDD8CD',
        accent: '#0E5A4E',
        'accent-pressed': '#0A463D',
        'accent-soft': '#DEEAE5',
        'accent-ink': '#0B4A40',
        'on-accent': '#FBFAF7',
        // Status colours are only used for due / done / overdue / pending-sync meaning.
        done: '#1F6B4F',
        'done-bg': '#DDEDE4',
        due: '#8A5A12',
        'due-bg': '#F5E8D0',
        overdue: '#A33A2B',
        'overdue-bg': '#F7E1DC',
        pending: '#3C5675',
        'pending-bg': '#E1E8F0',
      },
      fontFamily: {
        // Hanken Grotesk, one family per weight (Expo Go registers each file as its own family).
        hk: ['HankenGrotesk_400Regular'],
        'hk-medium': ['HankenGrotesk_500Medium'],
        'hk-semibold': ['HankenGrotesk_600SemiBold'],
        'hk-bold': ['HankenGrotesk_700Bold'],
        'hk-extrabold': ['HankenGrotesk_800ExtraBold'],
      },
      fontSize: {
        display: ['30px', { lineHeight: '36px', letterSpacing: '-0.6px' }],
        title: ['22px', { lineHeight: '28px', letterSpacing: '-0.3px' }],
        heading: ['17px', { lineHeight: '24px', letterSpacing: '-0.1px' }],
        subhead: ['15px', { lineHeight: '22px', letterSpacing: '-0.1px' }],
        body: ['15px', { lineHeight: '22px', letterSpacing: '0px' }],
        small: ['13px', { lineHeight: '18px', letterSpacing: '0px' }],
        label: ['12px', { lineHeight: '16px', letterSpacing: '0.1px' }],
        micro: ['11px', { lineHeight: '14px', letterSpacing: '0.2px' }],
      },
      borderRadius: {
        card: '20px',
        field: '14px',
        chip: '999px',
      },
    },
  },
  plugins: [],
};

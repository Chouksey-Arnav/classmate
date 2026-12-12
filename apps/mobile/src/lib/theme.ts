// Brand tokens sampled from the signature/launch intro animations.
// Keep every color in the app coming from here so the intro → app hand-off is seamless.
export const colors = {
  paper: '#FAFAF7', // intro background — app background must match exactly
  surface: '#FFFFFF',
  ink: '#1D2125', // logo dark stroke
  inkMuted: '#5B6168',
  inkFaint: '#9AA0A6',
  line: '#E8E8E3',
  ember: '#D85934', // logo accent stroke
  emberSoft: '#FBE9E3',
  success: '#2F7D5B',
  danger: '#B3261E',
} as const;

export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
} as const;

export const radius = { sm: 10, md: 16, lg: 24, pill: 999 } as const;
export const space = (n: number) => n * 4;

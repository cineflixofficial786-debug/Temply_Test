// Values match the V7 kit's portable app-light palette.
export const light = {
  background: '#F6F5F1',
  ink: '#1C1A3B',
  link: '#5B4BFF',
  muted: '#5A5770',
  primary: '#5B4BFF',
  surface: '#FFFFFF',
  neutral: '#E3E0D6',
  line: '#D9D6CC',
  control: '#5A5770',
  error: '#B42318',
  success: '#1E7A4C',
} as const;

export const dark = {
  background: '#0F0E22', ink: '#F6F5F1', link: '#8B82FF', muted: '#A7A3C2', primary: '#5B4BFF',
  surface: '#1C1A3B', neutral: '#2A2753', line: '#2F2C56', control: '#6F6A96', error: '#FF8A80', success: '#5FD39A',
} as const;

export const spacing = { md: 16, lg: 24 } as const;

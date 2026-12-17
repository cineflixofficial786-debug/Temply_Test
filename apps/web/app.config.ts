import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Temply Web',
  slug: 'temply-web',
  version: '0.1.0',
  platforms: ['web'],
  plugins: ['expo-router'],
  web: { bundler: 'metro', output: 'static' },
};

export default config;

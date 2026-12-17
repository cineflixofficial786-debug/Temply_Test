import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'Temply',
  slug: 'temply-mobile',
  version: '0.1.0',
  userInterfaceStyle: 'automatic',
  scheme: process.env.TEMPLY_NATIVE_SCHEME || 'temply-dev',
  platforms: ['android', 'ios'],
  ...(process.env.EXPO_PUBLIC_EAS_PROJECT_ID ? { extra: { eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID } } } : {}),
  icon: './assets/app-icon.png',
  plugins: ['expo-router', ['expo-secure-store', { configureAndroidBackup: true }],
    ['expo-splash-screen', { image: './assets/brand-foreground.png', imageWidth: 250, backgroundColor: '#1C1A3B' }],
    ['expo-notifications', { defaultChannel: 'inbox' }]],
  android: {
    adaptiveIcon: { foregroundImage: './assets/brand-foreground.png', backgroundColor: '#1C1A3B' },
    ...(process.env.TEMPLY_ANDROID_PACKAGE ? { package: process.env.TEMPLY_ANDROID_PACKAGE } : {}),
    ...(process.env.TEMPLY_ANDROID_GOOGLE_SERVICES
      ? { googleServicesFile: process.env.TEMPLY_ANDROID_GOOGLE_SERVICES } : {}),
  },
  ...(process.env.TEMPLY_IOS_BUNDLE_ID
    ? { ios: { bundleIdentifier: process.env.TEMPLY_IOS_BUNDLE_ID } }
    : {}),
};

export default config;

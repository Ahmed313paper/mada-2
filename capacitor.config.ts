import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mirva.mada',
  appName: 'MADA',
  webDir: 'dist',
  android: {
    backgroundColor: '#059669',
    allowMixedContent: true,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;

import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.noorsakinah.app',
  appName: 'NoorSakinah',
  webDir: 'dist',
  android: {
    backgroundColor: '#07251E',
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    LocalNotifications: {
      iconColor: '#07251E',
    },
  },
};

export default config;

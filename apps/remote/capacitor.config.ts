import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.f0rger.lyricverse.remote',
  appName: 'Lyricverse',
  webDir: 'dist',
  backgroundColor: '#150c2c',
  server: {
    // http scheme so the app can open ws:// and http:// connections to the PC on the home network.
    androidScheme: 'http',
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#150c2c',
  },
  plugins: {
    // Native HTTP for fetch: lets the app read GitHub release files without CORS trouble.
    CapacitorHttp: { enabled: true },
    // Self-hosted live updates from GitHub releases. Everything Capgo-cloud is switched off.
    CapacitorUpdater: {
      autoUpdate: false,
      updateUrl: '',
      statsUrl: '',
      channelUrl: '',
      appReadyTimeout: 15000,
      autoDeleteFailed: true,
      autoDeletePrevious: true,
      resetWhenUpdate: true,
      shakeMenu: false,
      allowPreview: false,
      allowModifyUrl: false,
      nativeUpdatePrompt: false,
      periodCheckDelay: 0,
      disableJSLogging: true,
    },
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#00000000',
    },
    Keyboard: { resize: 'none' },
  },
};

export default config;

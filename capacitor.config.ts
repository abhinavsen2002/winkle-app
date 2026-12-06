import type { CapacitorConfig } from '@capacitor/cli';
import brand from './brand.json';

// The web UI is bundled inside the APK (webDir), so there is nothing to host.
// CAP_DEV=1 is ONLY for smoke-testing against the local emulators (plain http to 10.0.2.2).
const dev = process.env.CAP_DEV === '1';

const config: CapacitorConfig = {
  appId: brand.appId, // from brand.json. PERMANENT once published (Play and App Store). Deliberately not the product name, so a rebrand never forces a new listing.
  appName: brand.name, // single source of truth: brand.json
  webDir: 'dist',
  backgroundColor: '#F7F1E6',
  android: { adjustMarginsForEdgeToEdge: 'force' }, // keep the tab bar clear of the gesture bar
  ios: { contentInset: 'never' }, // web content runs edge to edge; the UI handles notch/home bar via env(safe-area-inset-*) (viewport-fit=cover)
  ...(dev ? { server: { androidScheme: 'http', cleartext: true } } : {}),
  plugins: {
    SplashScreen: { launchShowDuration: 0, backgroundColor: '#F7F1E6' },
  },
};

export default config;

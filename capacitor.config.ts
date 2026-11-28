import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ilsenzanima.webcad',
  appName: 'Finanza Privata',
  webDir: 'out',
  server: {
    // Indirizzo del sito Vercel che l'app apre
    url: 'https://web-cad-lac.vercel.app',
    // Solo HTTPS: niente traffico in chiaro che si possa leggere o modificare sul Wi-Fi
    cleartext: false,
    // Dentro l'app si apre solo il sito qui sopra (sempre permesso da Capacitor).
    // Qualsiasi altro link (es. Google) si apre nel browser del telefono, cosi'
    // nessun sito esterno riceve i poteri nativi dell'app (file, installazione APK).
    allowNavigation: []
  }
};

export default config;

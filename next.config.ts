import type { NextConfig } from "next";

// Regole su cosa la pagina puo' caricare. Per ora e' in modalita' "solo segnalazione"
// (Content-Security-Policy-Report-Only): il browser NON blocca nulla, scrive solo
// avvisi in console. Quando avremo verificato che non ci sono avvisi si potra'
// passare alla versione che blocca davvero.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://www.googleapis.com",
  "frame-src 'self' https://drive.google.com https://docs.google.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  // Nessun altro sito puo' mostrare il nostro dentro una cornice (anti clickjacking)
  { key: "X-Frame-Options", value: "DENY" },
  // Il browser non "indovina" il tipo dei file: un file di testo resta testo
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Quando si apre un link esterno, non gli si passa l'indirizzo completo della pagina
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Sempre e solo HTTPS per due anni, anche se si scrive http://
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Fotocamera e sensori di movimento solo per il nostro sito (scanner codici e 3D); niente microfono e posizione
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=(), accelerometer=(self), gyroscope=(self), magnetometer=(self)",
  },
  { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
];

const nextConfig: NextConfig = {
  turbopack: {
    resolveAlias: {
      // cascade-core (motore CAD 3D) trascina openscad-parser, che usa "fs"/"os"
      // (solo per la sintassi OpenSCAD, non usata da quest'app): fuori dal bundle browser.
      "openscad-parser": { browser: "./lib/stubs/openscad-parser-stub.js" },
    },
  },
  // Header di sicurezza aggiunti a ogni pagina e file del sito
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;

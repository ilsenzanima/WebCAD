# Finanza Privata

Gestionale personale e di famiglia: conti, spese, budget, scadenze, calendario,
lista della spesa, fornitori e progetti.

## Tecnologie

- **Next.js** (App Router) per il sito web
- **Supabase** per database e login
- **Capacitor** per l'app Android (cartella `android/`)

## Avvio in locale

```bash
npm install      # installa le dipendenze
npm run dev      # avvia il sito su http://localhost:3000
```

Serve un file `.env.local` con le chiavi di Supabase.

## Note tecniche

Alcuni identificativi contengono ancora il vecchio nome "webcad" e vanno
lasciati così, perché servono all'aggiornamento automatico dell'app Android:

- ID dell'app Android: `com.ilsenzanima.webcad`
- File APK in `public/downloads/webcad-*.apk`
- Indirizzo Vercel: `web-cad-lac.vercel.app`

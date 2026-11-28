/**
 * Accetta solo percorsi interni al sito (es. "/dashboard/spese").
 * Blocca tutto cio' che potrebbe portare su un altro sito: "//sito.com",
 * "/\sito.com", "@sito.com", "https://...", ecc. In quei casi usa il fallback.
 */
export function safeNextPath(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next) return fallback;
  // Deve iniziare con una sola "/" seguita da qualcosa che non sia "/" o "\"
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  // Niente caratteri di controllo (tab, a capo...) che i browser ignorano nei link
  if (/[\u0000-\u001F\u007F\\]/.test(next)) return fallback;
  return next;
}

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";

/**
 * Client Supabase con la chiave segreta (service role): salta le regole RLS,
 * quindi va usato SOLO sul server e solo dopo aver controllato che chi chiama
 * sia un admin. La chiave sta solo nelle variabili d'ambiente di Vercel
 * (SUPABASE_SERVICE_ROLE_KEY, senza prefisso NEXT_PUBLIC_, cosi' non arriva mai al browser).
 * Restituisce null se la chiave non e' configurata.
 */
export function createAdminClient() {
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!serviceKey) return null;
  return createSupabaseClient<Database>(
    (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim(),
    serviceKey,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
  );
}

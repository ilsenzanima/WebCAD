import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safeRedirect";

/**
 * Route Handler per il callback OAuth di Supabase.
 * Supabase reindirizza qui dopo la verifica email o OAuth.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // Solo percorsi interni: evita che un link porti su un sito esterno dopo il login
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // Reindirizza alla login con messaggio di errore
  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}

"use server";

import { createClient } from "@/lib/supabase/server";
import { createIsolatedClient } from "@/lib/supabase/isolated";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";
import type { FamilyMember } from "@/lib/types/database";

// Solo chi ha una riga in family_members con ruolo "admin" e' admin.
// Chi non ha nessuna riga (es. un account creato da un estraneo) non lo e'.
async function requireAdmin() {
  const supabase = (await createClient()) as any;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Non autenticato");

  const { data: me } = await supabase
    .from("family_members")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  const isAdmin = me?.role === "admin";
  if (!isAdmin) throw new Error("Solo un amministratore può gestire i membri della famiglia");

  return { supabase, user };
}

export async function getFamilyMembers(): Promise<FamilyMember[]> {
  try {
    const supabase = (await createClient()) as any;
    const { data, error } = await supabase
      .from("family_members")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) throw new Error(error.message);
    return data || [];
  } catch (err: any) {
    console.error("Errore getFamilyMembers:", err.message);
    return [];
  }
}

export async function getMyRole(): Promise<"admin" | "member"> {
  try {
    const supabase = (await createClient()) as any;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return "member";


    const { data } = await supabase
      .from("family_members")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();

    // Senza riga in family_members si e' "member": nessun accesso a Finanze
    return data?.role === "admin" ? "admin" : "member";
  } catch {
    // In caso di errore meglio negare che concedere
    return "member";
  }
}

export async function createFamilyMember(formData: {
  full_name: string;
  email: string;
  password: string;
  role: "admin" | "member";
}): Promise<{ success: boolean; error?: string; needsConfirmation?: boolean }> {
  try {
    const { supabase } = await requireAdmin();

    if (formData.password.length < 10) {
      return { success: false, error: "La password deve contenere almeno 10 caratteri" };
    }

    let newUserId: string;
    let needsConfirmation = false;

    const admin = createAdminClient();
    if (admin) {
      // Modo consigliato: crea l'account dal server con la chiave segreta.
      // Funziona anche con la registrazione pubblica disattivata in Supabase.
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: formData.email,
        password: formData.password,
        email_confirm: true,
        user_metadata: { full_name: formData.full_name },
      });
      if (createError) throw new Error(createError.message);
      if (!created.user) throw new Error("Creazione account non riuscita");
      newUserId = created.user.id;
    } else {
      // Ripiego se SUPABASE_SERVICE_ROLE_KEY non e' configurata: registrazione
      // pubblica (funziona solo se in Supabase e' ancora attiva).
      // Client isolato: non tocca la sessione dell'amministratore.
      const isolated = createIsolatedClient();
      const { data: signUpData, error: signUpError } = await isolated.auth.signUp({
        email: formData.email,
        password: formData.password,
        options: { data: { full_name: formData.full_name } },
      });
      if (signUpError) throw new Error(signUpError.message);
      if (!signUpData.user) throw new Error("Creazione account non riuscita");
      newUserId = signUpData.user.id;
      needsConfirmation = !signUpData.session;
    }

    const { error: insertError } = await supabase.from("family_members").insert({
      user_id: newUserId,
      display_name: formData.full_name,
      role: formData.role,
    });

    if (insertError) throw new Error(insertError.message);

    revalidatePath("/dashboard/settings");
    // Se il progetto Supabase richiede la conferma email, non c'e' ancora una sessione:
    // il familiare dovra' cliccare il link ricevuto prima di poter accedere.
    return { success: true, needsConfirmation };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function removeFamilyMember(userId: string) {
  try {
    const { supabase } = await requireAdmin();

    const { error } = await supabase.from("family_members").delete().eq("user_id", userId);
    if (error) throw new Error(error.message);

    revalidatePath("/dashboard/settings");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

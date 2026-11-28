"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import {
  uploadFileToGoogleDrive,
  listFilesInFolder,
  getOrCreateSupplierYearFolderId,
  moveFileToFolder,
  GOOGLE_CONFIG,
} from "@/lib/gdrive";
import {
  getOrCreateDedicatedGoogleCalendar,
  syncScheduleToGoogleCalendar,
  listGoogleCalendars,
  fetchGoogleCalendarEvents,
} from "@/lib/gcalendar";
import { createDocumentWithFinancials } from "@/app/actions/documents";
// Helper interni (ricevono supabase/userId): stanno in lib/ e non qui, perche'
// ogni funzione esportata da un file "use server" diventa richiamabile dal browser.
import { getValidAccessToken } from "@/lib/googleServer";


export async function getGoogleConnectionStatus() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { connected: false };

  const { data } = await supabase
    .from("user_google_tokens")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  return { connected: !!data };
}

export async function disconnectGoogleDrive() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Non autenticato");

    // Revoca il permesso anche presso Google (best-effort), non solo nel nostro database:
    // cosi' un token eventualmente copiato non funziona piu'.
    const { data: tokenRow } = await (supabase as any)
      .from("user_google_tokens")
      .select("refresh_token, access_token")
      .eq("user_id", user.id)
      .maybeSingle();
    const tokenToRevoke = tokenRow?.refresh_token || tokenRow?.access_token;
    if (tokenToRevoke) {
      try {
        await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: tokenToRevoke }),
        });
      } catch (revokeErr) {
        console.warn("Revoca token Google non riuscita:", revokeErr);
      }
    }

    const { error } = await supabase.from("user_google_tokens").delete().eq("user_id", user.id);
    if (error) throw new Error(error.message);

    revalidatePath("/dashboard/suppliers");
    revalidatePath("/dashboard/expenses");
    revalidatePath("/dashboard/settings");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Errore durante lo scollegamento" };
  }
}

export async function uploadSupplierDocumentToDrive(formData: FormData) {
  try {
    const supabase = (await createClient()) as any;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Non autenticato");

    const file = formData.get("file") as File | null;
    const fileName = formData.get("fileName") as string | null;
    if (!file || !fileName) throw new Error("File mancante");

    const supplierName = formData.get("supplierName") as string | null;
    const yearRaw = formData.get("year") as string | null;

    const accessToken = await getValidAccessToken(supabase, user.id);

    // Se conosciamo il fornitore, archiviamo il file nella sua cartella
    // organizzata per anno (<radice>/<Fornitore>/<Anno>) invece che alla rinfusa.
    const folderId = supplierName
      ? await getOrCreateSupplierYearFolderId({
          supplierName,
          year: yearRaw ? Number(yearRaw) : new Date().getFullYear(),
          accessToken,
        })
      : GOOGLE_CONFIG.rootFolderId;

    const result = await uploadFileToGoogleDrive({
      file,
      fileName,
      accessToken,
      folderId,
    });

    return { success: true, data: result };
  } catch (err: any) {
    return { success: false, error: err.message || "Errore durante il caricamento su Google Drive" };
  }
}

/**
 * Elenca i documenti ancora da smistare nella cartella "Scansioni" (inbox),
 * per la pagina di triage /dashboard/scansioni.
 */
export async function listScansioniDocuments() {
  try {
    const supabase = (await createClient()) as any;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Non autenticato");

    const accessToken = await getValidAccessToken(supabase, user.id);
    const files = await listFilesInFolder({ folderId: GOOGLE_CONFIG.scansioniFolderId, accessToken });

    const data = files.map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      size: f.size ? Number(f.size) : null,
      createdTime: f.createdTime || null,
      previewUrl: `https://drive.google.com/file/d/${f.id}/preview`,
      webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
    }));

    return { success: true, data };
  } catch (err: any) {
    return { success: false, error: err.message || "Errore durante il recupero dei documenti da smistare", data: [] };
  }
}

/**
 * Assegna un documento scansionato (nella cartella "Scansioni") a un fornitore:
 * sposta il file nella cartella <radice>/<Fornitore>/<Anno> su Drive e crea il
 * record collegato in supplier_documents. Il file esce dalla cartella Scansioni.
 */
export async function assignScansioneDocument({
  fileId,
  fileSize,
  supplierId,
  supplierName,
  year,
  title,
  docType,
  amount,
  categoryId,
  categoryName,
  consumptionValue,
  periodStart,
  periodEnd,
  isPaid,
  date,
}: {
  fileId: string;
  fileSize?: number | null;
  supplierId: string;
  supplierName: string;
  year: number;
  title: string;
  docType: "contratto" | "bolletta" | "altro";
  amount?: number | null;
  categoryId?: string | null;
  categoryName?: string;
  consumptionValue?: number | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  isPaid?: boolean;
  date?: string | null;
}) {
  try {
    const supabase = (await createClient()) as any;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Non autenticato");

    if (!supplierId || !supplierName) throw new Error("Seleziona il fornitore a cui assegnare il documento");
    if (!year || year < 1900) throw new Error("Anno non valido");

    const accessToken = await getValidAccessToken(supabase, user.id);

    const targetFolderId = await getOrCreateSupplierYearFolderId({ supplierName, year, accessToken });

    const moved = await moveFileToFolder({
      fileId,
      newParentId: targetFolderId,
      oldParentId: GOOGLE_CONFIG.scansioniFolderId,
      accessToken,
    });

    const fileUrl = moved.webViewLink || moved.webContentLink || `https://drive.google.com/file/d/${fileId}/view`;

    const docRes = await createDocumentWithFinancials({
      supplier_id: supplierId,
      title,
      file_url: fileUrl,
      gdrive_file_id: fileId,
      file_size: fileSize ?? null,
      doc_type: docType,
      document_year: year,
      amount,
      category_id: categoryId,
      category_name: categoryName,
      consumption_value: consumptionValue,
      period_start: periodStart,
      period_end: periodEnd,
      is_paid: isPaid,
      date,
    });

    if (!docRes.success) throw new Error(docRes.error || "Errore durante la creazione del documento");

    revalidatePath("/dashboard/scansioni");
    revalidatePath(`/dashboard/suppliers/${supplierId}`);

    return { success: true, data: docRes.data };
  } catch (err: any) {
    return { success: false, error: err.message || "Errore durante l'assegnazione del documento" };
  }
}

/**
 * Elenca i calendari Google dell'utente (per la selezione in Impostazioni), marcando quelli
 * gia' scelti per la visualizzazione in sola lettura nel Calendario Finanziario.
 */
export async function getGoogleCalendarsForSelection() {
  try {
    const supabase = (await createClient()) as any;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Non autenticato");

    const accessToken = await getValidAccessToken(supabase, user.id);
    const calendars = await listGoogleCalendars(accessToken);

    const { data: tokenRow } = await supabase
      .from("user_google_tokens")
      .select("selected_calendars")
      .eq("user_id", user.id)
      .maybeSingle();

    const selectedIds = new Set((tokenRow?.selected_calendars || []).map((c: any) => c.id));

    return {
      success: true,
      calendars: calendars.map((cal) => ({ ...cal, selected: selectedIds.has(cal.id) })),
    };
  } catch (err: any) {
    return { success: false, error: err.message, calendars: [] };
  }
}

/**
 * Salva quali calendari Google secondari mostrare, in sola lettura, nel Calendario
 * Finanziario (non vengono mai scritti: solo letti per essere mostrati accanto a spese e
 * scadenze).
 */
export async function saveSelectedGoogleCalendars(
  calendars: { id: string; summary: string; backgroundColor?: string }[]
) {
  try {
    const supabase = (await createClient()) as any;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Non autenticato");

    const { error } = await supabase
      .from("user_google_tokens")
      .update({ selected_calendars: calendars })
      .eq("user_id", user.id);
    if (error) throw new Error(error.message);

    revalidatePath("/dashboard/calendar");
    revalidatePath("/dashboard/settings");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Legge (best-effort, sola lettura) gli eventi dei calendari Google selezionati in
 * Impostazioni, in un intervallo di date. Non solleva mai errori: se Google non e'
 * collegato, nessun calendario e' selezionato o la richiesta fallisce, il Calendario
 * Finanziario continua a funzionare semplicemente senza eventi Google.
 */
export async function getSelectedGoogleCalendarEvents(timeMin: string, timeMax: string) {
  try {
    const supabase = (await createClient()) as any;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: true, events: [] };

    const { data: tokenRow } = await supabase
      .from("user_google_tokens")
      .select("selected_calendars")
      .eq("user_id", user.id)
      .maybeSingle();

    const selectedCalendars: { id: string; summary: string; backgroundColor?: string }[] =
      tokenRow?.selected_calendars || [];
    if (selectedCalendars.length === 0) return { success: true, events: [] };

    const accessToken = await getValidAccessToken(supabase, user.id);

    const results = await Promise.all(
      selectedCalendars.map((cal) =>
        fetchGoogleCalendarEvents({
          accessToken,
          calendarId: cal.id,
          calendarName: cal.summary,
          calendarColor: cal.backgroundColor,
          timeMin,
          timeMax,
        })
      )
    );

    return { success: true, events: results.flat() };
  } catch {
    return { success: true, events: [] };
  }
}

export async function syncSchedulesToCalendar(schedules: {
  id: string;
  amount: number;
  description?: string | null;
  due_date: string;
  category?: string;
  supplier_name?: string;
  is_paid?: boolean;
  google_event_id?: string | null;
}[]) {
  try {
    const supabase = (await createClient()) as any;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Non autenticato");

    const accessToken = await getValidAccessToken(supabase, user.id);
    const calendarId = await getOrCreateDedicatedGoogleCalendar(accessToken);

    const updates: { id: string; google_event_id: string }[] = [];

    for (const schedule of schedules) {
      const event = await syncScheduleToGoogleCalendar({
        schedule,
        accessToken,
        calendarId,
        eventId: schedule.google_event_id,
      });

      if (event?.id && event.id !== schedule.google_event_id) {
        await supabase
          .from("payment_schedules")
          .update({ google_event_id: event.id })
          .eq("id", schedule.id)
          .eq("user_id", user.id);
        updates.push({ id: schedule.id, google_event_id: event.id });
      }
    }

    revalidatePath("/dashboard/schedules");
    return { success: true, synced: schedules.length, updates };
  } catch (err: any) {
    return { success: false, error: err.message || "Errore durante la sincronizzazione con Google Calendar" };
  }
}

import { redirect } from "next/navigation";

/**
 * Pagina principale - Finanza Privata
 * Non mostra contenuti: rimanda sempre alla dashboard
 * (proxy.ts manda al login chi non è autenticato).
 */
export default function HomePage() {
  redirect("/dashboard");
}

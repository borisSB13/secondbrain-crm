import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { isBypass } from "@/lib/me";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  AccessDenied: "Connexion refusée.",
  Domain: "Seuls les comptes Google @sbrain.io peuvent se connecter.",
  Unknown: "Ce compte @sbrain.io n'est pas dans la liste des utilisateurs du CRM.",
  Configuration: "L'authentification Google n'est pas configurée (AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET).",
  OAuthCallbackError: "Google n'a pas accepté la connexion. Réessaie.",
};

/** Page de connexion : bouton Google, réservé aux utilisateurs @sbrain.io listés dans `users`. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; callbackUrl?: string }> }) {
  const { error, callbackUrl } = await searchParams;
  if ((await isBypass()) || (await auth())?.user) redirect(callbackUrl && callbackUrl.startsWith("/") ? callbackUrl : "/");
  return (
    <div className="mx-auto mt-16 max-w-sm">
      <section className="card text-center">
        <div className="mx-auto mb-3 h-10 w-10 rounded bg-[var(--navy)]" />
        <h1 className="text-xl font-semibold">SecondBrain CRM</h1>
        <p className="muted mt-1 text-sm">Accès réservé à l'équipe SecondBrain (compte Google @sbrain.io).</p>
        {error && <div className="mt-3 rounded border border-red-200 bg-red-50 px-2 py-1 text-sm text-red-700">{ERRORS[error] ?? `Erreur de connexion (${error}).`}</div>}
        <form className="mt-4" action={async () => { "use server"; await signIn("google", { redirectTo: callbackUrl && callbackUrl.startsWith("/") ? callbackUrl : "/" }); }}>
          <button type="submit" className="btn-primary w-full">Se connecter avec Google</button>
        </form>
        <p className="muted mt-3 text-xs">La connexion donne aussi accès à Gmail (lecture), Google Sheets et Google Contacts pour les exports et le scan des échanges.</p>
      </section>
    </div>
  );
}

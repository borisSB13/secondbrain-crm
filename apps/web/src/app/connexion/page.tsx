import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { isBypass } from "@/lib/me";
import { headers } from "next/headers";
import { isNativeApp } from "@/lib/native";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  AccessDenied: "Connexion refusée.",
  Domain: "Seuls les comptes Google @sbrain.io peuvent se connecter.",
  Unknown: "Ce compte @sbrain.io n'est pas dans la liste des utilisateurs du CRM.",
  Configuration: "L'authentification Google n'est pas encore configurée : ajoute les secrets GitHub AUTH_GOOGLE_ID et AUTH_GOOGLE_SECRET puis relance le déploiement.",
  OAuthCallbackError: "Google n'a pas accepté la connexion. Réessaie.",
};

function GoogleIcon() {
  return (
<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-2.8-.4-4H24v7.3h12.1c-.3 2-1.6 5-4.6 7l7 5.4c4.2-3.9 6.6-9.6 6.6-15.7z" /><path fill="#34A853" d="M24 46c6 0 11-2 14.6-5.4l-7-5.4c-1.9 1.3-4.4 2.2-7.6 2.2-5.8 0-10.8-3.9-12.6-9.4l-7.3 5.6C7.7 40.8 15.3 46 24 46z" /><path fill="#FBBC05" d="M11.4 28c-.5-1.3-.7-2.7-.7-4.1s.3-2.8.7-4.1l-7.3-5.6C2.7 17.2 2 20.5 2 24s.7 6.8 2.1 9.7l7.3-5.7z" /><path fill="#EA4335" d="M24 10.6c3.3 0 5.5 1.4 6.8 2.6l5-4.9C32.7 5.4 28.9 3.5 24 3.5c-8.7 0-16.3 5.2-19.9 12.8l7.3 5.6c1.8-5.4 6.8-9.3 12.6-9.3z" /></svg>
  );
}

/** Page de connexion aux couleurs SecondBrain : bandeau bleu marine avec le logo, bouton Google vert. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; callbackUrl?: string }> }) {
  const { error, callbackUrl } = await searchParams;
  const native = isNativeApp((await headers()).get("user-agent")); // app Android : Google refuse sa fenêtre dans un WebView → navigateur système puis retour par /app/handoff
  const gid = (process.env.AUTH_GOOGLE_ID ?? "").trim(); const configured = Boolean(gid) && gid !== "none" && gid !== "-";
  if ((await isBypass()) || (await auth())?.user) redirect(callbackUrl && /^\/(?![\/\\])/.test(callbackUrl) ? callbackUrl : "/"); // chemin local uniquement (pas de //hote ni /\hote : redirection ouverte)
  return (
    <div className="mx-auto mt-14 max-w-sm">
      <section className="overflow-hidden rounded-[var(--radius)] bg-white shadow-[var(--shadow)]">
        <div className="bg-[var(--navy)] px-6 py-7 text-center">
          <img src="/secondbrain.png" alt="SecondBrain" className="mx-auto h-7 w-auto" />
          <div className="mt-2 text-xs font-light tracking-[0.2em] text-[#c6d3e4]">CRM</div>
        </div>
        <div className="px-6 py-6 text-center">
          <h1 className="text-lg">Connexion</h1>
          <p className="muted mt-1 text-sm">Accès réservé à l’équipe SecondBrain (compte Google @sbrain.io).</p>
          {error && <div className="mt-3 rounded-lg bg-[var(--red-soft)] px-3 py-2 text-sm text-[var(--red)]">{ERRORS[error] ?? `Erreur de connexion (${error}).`}</div>}
          {!configured && !error && <div className="mt-3 rounded-lg bg-[var(--amber-soft)] px-3 py-2 text-sm text-[#9a6614]">{ERRORS.Configuration}</div>}
          {native ? (
            <a href="/app/handoff" data-native-browser className="btn-primary mt-5 flex w-full justify-center py-2.5 text-sm">
              <GoogleIcon />Se connecter avec Google
            </a>
          ) : (
          <form className="mt-5" action={async () => { "use server"; await signIn("google", { redirectTo: callbackUrl && /^\/(?![\/\\])/.test(callbackUrl) ? callbackUrl : "/" }); }}>
            <button type="submit" className="btn-primary w-full justify-center py-2.5 text-sm">
              <GoogleIcon />
              Se connecter avec Google
            </button>
          </form>
          )}
          {native && <p className="muted mt-3 text-xs">La connexion s’ouvre dans Chrome, puis revient automatiquement dans l’application.</p>}
          <p className="muted mt-4 text-xs">La connexion donne aussi accès à Gmail (lecture), Google Sheets et Google Contacts pour les exports et le scan des échanges.</p>
        </div>
      </section>
    </div>
  );
}

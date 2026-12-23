import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/me";
import { fmtDate } from "@/lib/format";
import { forgetGoogleToken } from "@/app/actions/profile";
import GranolaKeyForm from "./GranolaKeyForm";

export const dynamic = "force-dynamic";

const SCOPE_LABEL: Record<string, string> = { "https://www.googleapis.com/auth/gmail.readonly": "Gmail (lecture)", "https://www.googleapis.com/auth/spreadsheets": "Google Sheets", "https://www.googleapis.com/auth/contacts": "Google Contacts" };

/** Mon profil : connexion Google (scopes accordés, token stocké) et clé Granola personnelle. */
export default async function ProfilePage() {
  const me = await currentUser();
  const u = await getDb().user.findUnique({ where: { code: me.code } });
  if (!u) return <div className="card">Utilisateur inconnu.</div>;
  const scopes = u.googleScope.split(/\s+/).filter((s) => SCOPE_LABEL[s]);
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <section className="card">
        <h1 className="text-xl font-semibold">Mon profil</h1>
        <div className="mt-1 text-sm">{u.name} <span className="muted">· {u.email ?? "—"} · code {u.code}</span>{me.bypass && <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-amber-800">mode sans authentification (dev)</span>}</div>
      </section>
      <section className="card">
        <h2 className="font-semibold">Google</h2>
        {u.googleRefreshTokenEnc ? (
          <div className="mt-1 text-sm">
            <div><span className="text-emerald-700">Connecté</span> depuis le {fmtDate(u.googleConnectedAt)} · accès : {scopes.length ? scopes.map((s) => SCOPE_LABEL[s]).join(", ") : "identité seulement"}</div>
            {scopes.length < 3 && <div className="muted mt-1 text-xs">Certains accès n'ont pas été accordés : déconnecte-toi puis reconnecte-toi en acceptant Gmail, Sheets et Contacts pour les exports et le scan des échanges.</div>}
            <form action={async () => { "use server"; await forgetGoogleToken(); }} className="mt-2"><button type="submit" className="btn-sm">Oublier le jeton Google</button></form>
          </div>
        ) : (
          <p className="muted mt-1 text-sm">Aucun jeton Google stocké : il est enregistré (chiffré) à la connexion avec Google, en acceptant les accès Gmail, Sheets et Contacts.</p>
        )}
      </section>
      <section className="card">
        <h2 className="font-semibold">Application Android</h2>
        <p className="muted mb-2 text-sm">Version light du CRM (Chasse et Events) dans une app. Depuis le téléphone, connecté au CRM : télécharger le fichier puis l’ouvrir pour l’installer (autoriser l’installation depuis ce navigateur). Une version déjà installée se met à jour en réinstallant par-dessus.</p>
        <a className="btn-sm" href="/secondbrain.apk" download>⬇ Télécharger secondbrain.apk</a>
      </section>
      <section className="card">
        <h2 className="font-semibold">Granola</h2>
        <p className="muted mb-2 text-sm">Dans Granola : Connect → Personal API keys → Create new key (clé personnelle, scope « Personal notes »). La clé est stockée chiffrée et sert à récupérer tes réunions.</p>
        <GranolaKeyForm connected={Boolean(u.granolaApiKeyEnc)} />
        {u.granolaApiKeyEnc && <div className="mt-1 text-sm text-emerald-700">Clé enregistrée.</div>}
      </section>
    </div>
  );
}

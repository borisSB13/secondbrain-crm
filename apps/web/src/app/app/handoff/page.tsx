import { redirect } from "next/navigation";
import { currentUser } from "@/lib/me";
import { createHandoff, purgeHandoffs } from "@/lib/handoff";
import { NATIVE_SCHEME } from "@/lib/native";
import HandoffReturn from "./HandoffReturn";

export const dynamic = "force-dynamic";

/**
 * Passage de session vers l'app Android : cette page s'ouvre dans le navigateur système (Chrome) une fois la
 * connexion Google faite, crée un jeton à usage unique et renvoie vers l'app (io.sbrain.crm://auth?t=…).
 */
export default async function HandoffPage() {
  const me = await currentUser();
  if (!me.code) redirect("/connexion?callbackUrl=/app/handoff");
  await purgeHandoffs().catch(() => {});
  const token = await createHandoff(me.code);
  const url = `${NATIVE_SCHEME}://auth?t=${encodeURIComponent(token)}`;
  return (
    <div className="mx-auto mt-10 max-w-sm text-center">
      <section className="card px-6 py-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--green-soft)] text-[26px] text-[var(--green)]">✓</div>
        <h1 className="mt-4 text-lg">Connecté{me.name ? `, ${me.name}` : ""}</h1>
        <p className="muted mt-1 text-sm">Retour dans l’application SecondBrain…</p>
        <HandoffReturn url={url} />
        <p className="muted mt-5 text-xs">Lien valable 2 minutes, à usage unique. Si l’application ne s’ouvre pas, appuie sur le bouton ci-dessus, ou continue dans le navigateur avec <a className="underline" href="/app/chasse">la version light</a>.</p>
      </section>
    </div>
  );
}

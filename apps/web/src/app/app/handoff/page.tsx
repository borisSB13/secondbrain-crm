import { redirect } from "next/navigation";
import { currentUser } from "@/lib/me";
import { createHandoff, purgeHandoffs } from "@/lib/handoff";
import { NATIVE_SCHEME } from "@/lib/native";
import { CHALLENGE_RE } from "@/lib/handoffToken";
import HandoffReturn from "./HandoffReturn";

export const dynamic = "force-dynamic";

/**
 * Passage de session vers l'app Android : cette page s'ouvre dans le navigateur système (Chrome) une fois la
 * connexion Google faite, crée un jeton à usage unique et renvoie vers l'app (io.sbrain.crm://auth?t=…).
 */
export default async function HandoffPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const me = await currentUser();
  const { c } = await searchParams;
  const challenge = CHALLENGE_RE.test(c ?? "") ? (c as string) : "";
  if (!me.code) redirect(`/connexion?callbackUrl=${encodeURIComponent(`/app/handoff${challenge ? `?c=${challenge}` : ""}`)}`);
  if (!challenge) return (
    <div className="mx-auto mt-10 max-w-sm text-center"><section className="card px-6 py-8">
      <h1 className="text-lg">Page réservée à l’application</h1>
      <p className="muted mt-2 text-sm">Cette page termine la connexion de l’app Android et doit être ouverte depuis l’app. Dans un navigateur, utilise <a className="underline" href="/app/chasse">la version light</a>.</p>
    </section></div>
  );
  await purgeHandoffs().catch(() => {});
  const token = await createHandoff(me.code, challenge);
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

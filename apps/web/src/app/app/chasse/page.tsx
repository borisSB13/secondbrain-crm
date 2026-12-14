import { getMe } from "@/lib/me";
import { callList, weekStats } from "@/lib/queries/coldcall";
import { aiEnabled } from "@/lib/ai";
import CallList from "@/app/cold-call/CallList";
import CallSession from "@/app/cold-call/CallSession";

export const dynamic = "force-dynamic";

/** Version light › Chasse : uniquement le module cold call de la personne connectée (liste d'appels + COLD CALL PARTY). */
export default async function AppChassePage() {
  const me = await getMe();
  const [rows, ws] = await Promise.all([callList(me), weekStats(me)]);
  const late = rows.filter((r) => r.due === "late" || r.due === "today"), later = rows.filter((r) => r.due === "later"), nodate = rows.filter((r) => r.due === "none");
  const startable = [...late, ...nodate];
  return (
    <div className="flex flex-col gap-3">
      <h1 className="sr-only">Chasse</h1>
      <div className="flex items-center gap-3 px-1 text-[13px] text-[var(--muted)]">
        <span><b className="text-[18px] font-semibold text-[var(--navy)]">{rows.length}</b> à appeler</span>
        <span>{late.length} en retard ou aujourd’hui</span>
        <span className="ml-auto">{ws.calls} appel{ws.calls > 1 ? "s" : ""} · {ws.rdv} RDV sur 7 j</span>
      </div>
      <CallSession items={startable} enabled={startable.length > 0} aiOn={aiEnabled()} />
      <section className="card p-0">
        {rows.length ? <CallList owner={me} late={late} nodate={nodate} later={later} canReorder /> : (
          <div className="p-6 text-center text-sm text-[var(--muted)]"><b className="block text-[var(--ink)]">Ta liste d’appels est vide</b>Ajoute des contacts à appeler depuis le CRM complet (☎ sur un contact).</div>
        )}
      </section>
    </div>
  );
}

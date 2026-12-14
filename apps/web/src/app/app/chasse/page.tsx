import { getMe, currentUser } from "@/lib/me";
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
  const who = await currentUser();
  const today = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(new Date());
  return (
    <div className="flex flex-col gap-3">
      <h1 className="sr-only">Chasse</h1>
      <section className="lhero" aria-label="Résumé">
        <div className="greet"><span className="hi">Bonjour {who.name || who.code}</span><span className="sub">{today}</span></div>
        <div className="tiles">
          <div className="tile"><b>{rows.length}</b><span>à appeler</span></div>
          <div className={`tile ${late.length ? "warn" : ""}`}><b>{late.length}</b><span>en retard / aujourd’hui</span></div>
          <div className="tile ok"><b>{ws.calls}</b><span>appel{ws.calls > 1 ? "s" : ""} · 7 j</span></div>
          <div className="tile ok"><b>{ws.rdv}</b><span>RDV · 7 j</span></div>
        </div>
      </section>
      <CallSession items={startable} enabled={startable.length > 0} aiOn={aiEnabled()} />
      <section className="llist card p-0">
        {rows.length ? <CallList owner={me} late={late} nodate={nodate} later={later} canReorder /> : (
          <div className="lempty"><b className="block text-[var(--ink)]">Ta liste d’appels est vide</b>Ajoute des contacts à appeler depuis le CRM complet (☎ sur un contact).</div>
        )}
      </section>
    </div>
  );
}

import Link from "next/link";
import { getMe } from "@/lib/me";
import { callList, weekStats, huntList } from "@/lib/queries/coldcall";
import { getConfig } from "@/lib/config";
import { aiEnabled } from "@/lib/ai";
import { ownerName } from "@/lib/format";
import CallList from "./CallList";
import CallSession from "./CallSession";
import HuntList from "./HuntList";
import VoiceList from "./VoiceList";
import { manualTasks, connections } from "@/lib/outreach/queries";

export const dynamic = "force-dynamic";

export default async function ColdCallPage({ searchParams }: { searchParams: Promise<{ liste?: string; vue?: string }> }) {
  const sp = await searchParams; const me = await getMe();
  const who = sp.liste === "PM" || sp.liste === "BL" ? sp.liste : me;
  const other = who === "BL" ? "PM" : "BL";
  const hunt = sp.vue === "chasse"; const voice = sp.vue === "voice";
  const [rows, ws, otherCount, h, cfg, vtasks, vdone, vother, vconn, vconnDone] = await Promise.all([callList(who), weekStats(who), callList(other).then((l) => l.length), huntList(who), getConfig(), manualTasks(who), manualTasks(who, { done: true, days: 7 }), manualTasks(other).then((l) => l.length), connections(who), connections(who, { done: true, days: 7 })]);
  const vlate = vtasks.filter((t) => t.late).length; const fromCamp = rows.filter((r) => r.origin).length;
  const late = rows.filter((r) => r.due === "late" || r.due === "today"), later = rows.filter((r) => r.due === "later"), nodate = rows.filter((r) => r.due === "none");
  const startable = [...late, ...nodate];
  const q = (o: string, v: boolean | "voice") => `/cold-call?liste=${o}${v === "voice" ? "&vue=voice" : v ? "&vue=chasse" : ""}`;
  const cur: boolean | "voice" = voice ? "voice" : hunt;
  return (
    <div className="flex flex-col">
      <div className="cchead">
        <Link href={q(who, false)} className={`cccard ${hunt || voice ? "" : "on"}`} aria-current={!hunt && !voice}>
          <span className="ico"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg></span>
          <span><h2>Cold call</h2><span className="d">Ta liste d'appels et les COLD CALL PARTY</span></span>
          <span className="n"><b>{startable.length}</b><span>à appeler{fromCamp ? ` · ${fromCamp} campaign${fromCamp > 1 ? "s" : ""}` : ""}</span></span>
        </Link>
        <Link href={q(who, true)} className={`cccard ${hunt ? "on" : ""}`} aria-current={hunt}>
          <span className="ico"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /></svg></span>
          <span><h2>Chasse</h2><span className="d">Key people à adresser, compte par compte</span></span>
          <span className="n"><b>{h.total}</b><span>{h.never} jamais adressés</span></span>
        </Link>
        <Link href={q(who, "voice")} className={`cccard vn ${voice ? "on" : ""}`} aria-current={voice}>
          <span className="ico"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8" /></svg></span>
          <span><h2>Voice note</h2><span className="d">Notes vocales LinkedIn à envoyer (campaigns et nouvelles connexions)</span></span>
          <span className="n"><b>{vtasks.length + vconn.length}</b><span>{vlate ? `${vlate} en retard` : vconn.length ? `${vconn.length} hors campaign` : "à faire"}</span></span>
        </Link>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 sm:mb-4 sm:gap-3">
        <span className="muted hidden text-sm sm:inline">Liste de</span>
        <span className="owners">
          {[who, other].sort().map((o) => <Link key={o} href={q(o, cur)} className={`ownbtn ${o === who ? "on" : ""}`} aria-current={o === who ? "true" : undefined}><span className="av">{o}</span>{ownerName(o)}{o === me ? " (moi)" : ""} <small>· {voice ? `${o === who ? vtasks.length : vother} note${(o === who ? vtasks.length : vother) > 1 ? "s" : ""}` : `${o === who ? rows.length : otherCount} à appeler`}</small></Link>)}
        </span>
        {!voice && <span className="w-full sm:ml-auto sm:w-auto"><CallSession items={startable} enabled={who === me && startable.length > 0} aiOn={aiEnabled()} /></span>}
      </div>
      {voice ? (
        <VoiceList owner={who} me={me} tasks={vtasks} done={vdone} conns={vconn} connsDone={vconnDone} />
      ) : hunt ? (
        <section className="card p-0"><HuntList owner={who} accounts={h.accounts} ct={cfg.ct} acc={cfg.acc} /></section>
      ) : (
        <>
          <div className="kpis cckpis">
            <div className="kpi accent"><div className="lab">À appeler</div><div className="val">{rows.length}</div><div className="det">{nodate.length} sans date · {later.length} planifiés plus tard</div></div>
            <div className={`kpi ${late.some((r) => r.due === "late") ? "border border-[#f6cfcd]" : ""}`}><div className="lab">En retard ou aujourd'hui</div><div className="val">{late.length}</div><div className="det">{late.filter((r) => r.due === "late").length} en retard</div></div>
            <div className="kpi"><div className="lab">Appels sur 7 jours</div><div className="val">{ws.calls}</div><div className="det">loggués par {ownerName(who)}</div></div>
            <div className="kpi"><div className="lab">RDV obtenus sur 7 jours</div><div className="val">{ws.rdv}</div><div className="det">{ws.calls ? Math.round((ws.rdv / ws.calls) * 100) : 0} % des appels</div></div>
          </div>
          <section className="card p-0">
            {rows.length ? <CallList owner={who} late={late} nodate={nodate} later={later} canReorder /> : (
              <div className="p-6 text-center text-sm text-[var(--muted)]"><b className="block text-[var(--ink)]">{who === me ? "Ta" : "Sa"} liste d'appels est vide</b>Dans Contacts, sur une fiche compte ou dans la Chasse, clique sur ☎ pour ajouter un contact ici.</div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

import { outreachKpis } from "@/lib/outreach/queries";

/** Les quatre KPI de la maquette : prospects en campaign, envois du jour, réponses, RDV obtenus. */
export default async function OutreachKpis({ owner }: { owner?: string }) {
  const k = await outreachKpis(owner);
  return (
    <div className="kpis">
      <div className="kpi accent"><div className="lab">Prospects en campaign</div><div className="val">{k.inCamp}</div><div className="det">{k.running} campaign{k.running > 1 ? "s" : ""} en cours · {k.paused} en pause</div></div>
      <div className="kpi"><div className="lab">Envois aujourd&apos;hui</div><div className="val">{k.sentToday + k.queuedToday}</div><div className="det">{k.sentToday} envoyé{k.sentToday > 1 ? "s" : ""} · {k.queuedToday} à venir</div></div>
      <div className="kpi"><div className="lab">Réponses</div><div className="val">{k.replied}</div><div className="det">sur 30 jours · campaign arrêtée, suite dans la fiche contact</div></div>
      <div className="kpi"><div className="lab">RDV obtenus</div><div className="val">{k.rdv}</div><div className="det">remontés du CRM, sur 30 jours</div></div>
    </div>
  );
}

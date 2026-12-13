"use client";
import { useEffect, useState, useTransition } from "react";
import { generateSummary, loadEventBrief, type SummaryRecord } from "@/app/actions/ai";
import { AiSections, AiFooter } from "@/components/AiSummary";
import Modal from "@/components/Modal";

/**
 * Fenêtre « ✦ Brief » d'un compte présent sur le salon (usage n° 3) : charge le brief existant,
 * le génère s'il n'existe pas et que l'IA est activée, et permet de le régénérer.
 */
export default function EventBriefModal({ accountId, name, hasBrief, aiEnabled, onClose }: { accountId: string; name: string; hasBrief: boolean; aiEnabled: boolean; onClose: () => void }) {
  const [rec, setRec] = useState<SummaryRecord | null>(null);
  const [stage, setStage] = useState(hasBrief ? "Chargement…" : aiEnabled ? "Lecture des notes et rédaction du brief…" : "");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const gen = () => start(async () => {
    setError(""); setStage("Lecture des notes et rédaction du brief…");
    const r = await generateSummary("event_brief", accountId);
    setStage("");
    if (r.ok) setRec(r.data); else setError(r.error);
  });
  useEffect(() => {
    let alive = true;
    (async () => {
      const r = await loadEventBrief(accountId);
      if (!alive) return;
      if (r) { setRec(r); setStage(""); } else if (aiEnabled) gen(); else { setStage(""); setError("Résumé IA indisponible : aucun fournisseur IA n'est configuré."); }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);
  return (
    <Modal label={`Brief ${name}`} title={<><span className="text-[#7b5ea7]">✦</span> Brief {name}</>} sub="CRM · suggestions / NBA · voice assistant · sales team · avec nous" onClose={onClose}
      footer={<><span className="flex-1 text-left">{rec && !stage && <AiFooter r={rec} />}</span>{aiEnabled && rec && !stage && <button type="button" className="btn-sm" onClick={gen} disabled={pending}>↻ Régénérer</button>}<button type="button" className="btn-sm" onClick={onClose}>Fermer</button></>}>
      {stage && <div className="muted flex items-center gap-2 text-sm"><span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-[#d9cdf0] border-t-[#7b5ea7]" />{stage}</div>}
      {rec && !stage && <AiSections sections={rec.content.sections} />}
      {!rec && !stage && !error && <div className="muted text-sm">Aucun brief pour l'instant.</div>}
      {error && <div className="mt-2 rounded-lg border border-[#f6cfcd] bg-[var(--red-soft)] px-3 py-2 text-sm text-[var(--red)]">{error}{aiEnabled && <button type="button" className="btn-sm ml-2" onClick={gen} disabled={pending}>Réessayer</button>}</div>}
    </Modal>
  );
}

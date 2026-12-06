"use client";
import { useEffect, useState, useTransition } from "react";
import { generateSummary, loadEventBrief, type SummaryRecord } from "@/app/actions/ai";
import { AiSections, AiFooter } from "@/components/AiSummary";

/**
 * Fenêtre « ✦ Brief » d'un compte présent sur le salon (usage n° 3) : charge le brief existant,
 * le génère s'il n'existe pas et que l'IA est activée, et permet de le régénérer.
 */
export default function EventBriefModal({ accountId, name, hasBrief, aiEnabled, onClose }: { accountId: string; name: string; hasBrief: boolean; aiEnabled: boolean; onClose: () => void }) {
  const [rec, setRec] = useState<SummaryRecord | null>(null);
  const [stage, setStage] = useState(hasBrief ? "Chargement…" : aiEnabled ? "Lecture des notes Notion et rédaction du brief…" : "");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const gen = () => start(async () => {
    setError(""); setStage("Lecture des notes Notion et rédaction du brief…");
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
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-2 sm:items-center" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-lg bg-white p-4 shadow-xl" role="dialog" aria-label={`Brief ${name}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center gap-2"><h2 className="font-semibold"><span className="text-violet-600">✦</span> Brief {name}</h2><span className="flex-1" /><button type="button" className="btn-sm" onClick={onClose}>Fermer</button></div>
        {stage && <div className="muted flex items-center gap-2 text-sm"><span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-violet-300 border-t-violet-600" />{stage}</div>}
        {rec && !stage && <><AiSections sections={rec.content.sections} /><div className="mt-2 flex items-center gap-2"><AiFooter r={rec} /><span className="flex-1" />{aiEnabled && <button type="button" className="btn-sm" onClick={gen} disabled={pending}>↻ Régénérer</button>}</div></>}
        {!rec && !stage && !error && <div className="muted text-sm">Aucun brief pour l'instant.</div>}
        {error && <div className="mt-2 rounded border border-red-200 bg-red-50 px-2 py-1 text-sm text-red-700">{error}{aiEnabled && <button type="button" className="btn-sm ml-2" onClick={gen} disabled={pending}>Réessayer</button>}</div>}
      </div>
    </div>
  );
}

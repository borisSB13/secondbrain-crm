"use client";
import { useEffect, useRef, useState } from "react";
import { enrichContact, enrichPoll, type EnrichMeta } from "@/app/actions/enrich";
import type { EnrichKind } from "@/lib/fullenrich";
import { fmtDate } from "@/lib/format";

const POLL_MS = 6000, POLL_MAX = 30;
const LABEL: Record<EnrichKind, string> = { em: "l'email", te: "le numéro de mobile" };
const COST: Record<EnrichKind, string> = { em: "≈ 1 crédit si trouvé", te: "≈ 10 crédits si trouvé" };

/**
 * Étincelle ✦ FullEnrich à côté d'un champ Email / Téléphone : lance la recherche, suit son avancement (toutes les 6 s)
 * et affiche le résultat. Le champ est rempli automatiquement s'il est vide (voir enrichPoll).
 */
export default function EnrichButton({ contactId, kind, meta, enabled, blocked, onResult }: { contactId: string; kind: EnrichKind; meta: EnrichMeta; enabled: boolean; blocked?: string; onResult: (msg: string, ok: boolean) => void }) {
  const cur = meta[kind];
  const [busy, setBusy] = useState(cur?.st === "pending");
  const timer = useRef<number | null>(null);
  const n = useRef(0);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const poll = async () => {
    const r = await enrichPoll(contactId, kind);
    if (!r.ok) { setBusy(false); onResult(r.error, false); return; }
    if (r.state === "pending") { if (++n.current >= POLL_MAX) { setBusy(false); onResult("FullEnrich : résultat toujours en attente, réessayez plus tard.", false); return; } timer.current = window.setTimeout(() => void poll(), POLL_MS); return; }
    setBusy(false);
    if (r.state === "found") onResult(`FullEnrich : ${r.value}${r.written ? " ✓ enregistré" : " (champ déjà renseigné, valeur non écrasée)"}${r.detail ? ` · ${r.detail}` : ""}`, true);
    else onResult(`FullEnrich : aucun résultat pour ${LABEL[kind]} (0 crédit).`, false);
  };
  // Reprise d'une recherche lancée plus tôt (fiche rouverte pendant l'attente).
  useEffect(() => { if (cur?.st === "pending" && !timer.current) { setBusy(true); n.current = 0; timer.current = window.setTimeout(() => void poll(), 1500); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [cur?.st, cur?.id]);
  const start = async () => {
    if (busy) return;
    setBusy(true); n.current = 0;
    const r = await enrichContact(contactId, kind);
    if (!r.ok) { setBusy(false); onResult(r.error, false); return; }
    if (r.state === "pending") { timer.current = window.setTimeout(() => void poll(), POLL_MS); return; }
    setBusy(false);
    onResult(r.state === "found" ? `FullEnrich : ${r.value ?? ""}` : `FullEnrich : aucun résultat pour ${LABEL[kind]}.`, r.state === "found");
  };
  const title = !enabled ? "FullEnrich : clé API non configurée (Admin › Intégrations)" : blocked ? blocked : busy ? "Recherche FullEnrich en cours…"
    : cur?.st === "found" ? `Trouvé par FullEnrich le ${fmtDate(cur.at ?? "")}${cur.v ? ` : ${cur.v}` : ""} · relancer (${COST[kind]})`
    : cur?.st === "none" ? `Aucun résultat FullEnrich le ${fmtDate(cur.at ?? "")} · relancer (${COST[kind]})`
    : cur?.st === "err" ? `Dernière recherche en erreur${cur.err ? ` : ${cur.err}` : ""} · relancer` : `Rechercher ${LABEL[kind]} avec FullEnrich (${COST[kind]})`;
  return (
    <button type="button" className={`feb ${busy ? "busy" : ""} ${cur?.st === "found" ? "found" : cur?.st === "none" ? "none" : ""}`} disabled={!enabled || !!blocked || busy} title={title} aria-label={`FullEnrich : ${LABEL[kind]}`} aria-busy={busy} onClick={start}>
      {busy ? <span className="spin" aria-hidden="true" /> : "✦"}
    </button>
  );
}

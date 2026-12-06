"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { CallRow } from "@/lib/queries/coldcall";
import { logCallOutcome, removeFromCallList } from "@/app/actions/coldcall";
import { CALL_OUTCOMES, CALL_OUTCOME_ORDER, addDays, telHref, type CallOutcome, type CallSettings } from "@sbcrm/core";
import { fmtDate, ownerName, todayISO } from "@/lib/format";

const HINT = (cc: CallSettings): Record<CallOutcome, string> => ({
  rdv: "→ RDV confirmé · retiré de la liste", disc: "→ appel loggué · reste dans la liste", int: `→ Ok pour RDV · rappel J+${cc.int}`, nr: `→ rappel J+${cc.nr}, reste en liste`,
  cb: "choisir la date", no: "→ Not interested · retiré de la liste", bad: "→ numéro marqué faux · retiré de la liste (ou bascule sur le n° secondaire)",
});
const STYLE: Record<CallOutcome, string> = { rdv: "border-emerald-500 bg-emerald-50", disc: "border-zinc-400", int: "border-emerald-300 bg-emerald-50/50", nr: "border-amber-400 bg-amber-50", cb: "border-[var(--navy)] bg-blue-50", no: "border-red-300 bg-red-50", bad: "border-red-500 bg-red-50" };

/** COLD CALL PARTY !! : session d'appels plein écran avec saisie rapide du résultat au clavier (touches 1 à 7, Échap pour quitter). */
export default function CallSession({ items, enabled, settings }: { items: CallRow[]; enabled: boolean; settings: CallSettings }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0); const [calls, setCalls] = useState(0); const [rdv, setRdv] = useState(0);
  const [note, setNote] = useState(""); const [cb, setCb] = useState<string | null>(null);
  const [err, setErr] = useState(""); const [toast, setToast] = useState("");
  const [pending, start] = useTransition();
  const c = items[i];
  const next = () => { setI((x) => x + 1); setNote(""); setCb(null); setErr(""); };
  const end = () => { setOpen(false); setI(0); setCalls(0); setRdv(0); router.refresh(); };
  const outcome = (oc: CallOutcome) => {
    if (!c || pending) return;
    if (oc === "cb" && cb === null) { setCb(addDays(todayISO(), 1)); return; }
    start(async () => {
      const r = await logCallOutcome({ contactId: c.id, outcome: oc, note, callbackDate: cb ?? "" });
      if (!r.ok) { setErr(r.error); return; }
      setCalls((x) => x + 1); if (oc === "rdv") setRdv((x) => x + 1);
      setToast(r.message ?? ""); setTimeout(() => setToast(""), 2500); next();
    });
  };
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") { end(); return; }
      if ((e.target as HTMLElement)?.tagName === "TEXTAREA" || (e.target as HTMLElement)?.tagName === "INPUT") return;
      const oc = CALL_OUTCOME_ORDER.find((k) => CALL_OUTCOMES[k].key === e.key); if (oc) outcome(oc);
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });
  if (!open) return <button type="button" className="btn-primary" disabled={!enabled} onClick={() => setOpen(true)} title={enabled ? "" : "La session se lance sur ta propre liste"}>▶ COLD CALL PARTY !! ({items.length})</button>;
  const n = items.length;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--bg)]" role="dialog" aria-label="Cold call party">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-zinc-200 bg-white px-4 py-2 text-sm">
        <b>COLD CALL PARTY !!</b><span>{Math.min(i + 1, n)} / {n}</span>
        <div className="h-1.5 w-40 overflow-hidden rounded bg-zinc-200"><span className="block h-full bg-[var(--navy)]" style={{ width: `${Math.round((i / n) * 100)}%` }} /></div>
        <span>{calls} appel{calls > 1 ? "s" : ""} · {rdv} RDV</span>
        {toast && <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">{toast}</span>}
        <span className="ml-auto flex gap-2">{c && <button type="button" className="btn-sm" onClick={next}>Passer ⏭</button>}<button type="button" className="btn-sm" onClick={end}>Terminer</button></span>
      </div>
      {!c ? (
        <div className="mx-auto mt-16 max-w-md text-center"><div className="text-4xl">✓</div><h3 className="text-lg font-semibold">Session terminée</h3><p className="muted">{calls} appel{calls > 1 ? "s" : ""} loggué{calls > 1 ? "s" : ""} · {rdv} RDV fixé{rdv > 1 ? "s" : ""}</p><button type="button" className="btn-primary mt-3" onClick={end}>Retour à la liste</button></div>
      ) : (
        <div className="mx-auto grid max-w-6xl gap-4 p-4 md:grid-cols-2">
          <section className="card">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xl font-semibold">{c.fn} {c.ln}</span>
              {c.li && <a className="link text-sm" href={/^https?:\/\//.test(c.li) ? c.li : `https://${c.li}`} target="_blank" rel="noreferrer">LinkedIn ↗</a>}
              <button type="button" className="btn-sm ml-auto" title="Retirer de ta liste de cold call (sans logguer d'appel) et passer au suivant" onClick={() => start(async () => { await removeFromCallList(c.id); next(); })}>☎ Retirer</button>
              {c.callbackDate && <span className={`rounded-full px-2 py-0.5 text-xs ${c.due === "late" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>Rappel {fmtDate(c.callbackDate)}</span>}
            </div>
            <div className="muted mt-1 text-sm">{c.ti || "Poste non renseigné"} · <b className="text-[var(--navy)]">{c.an}</b> · {ownerName(c.ao)}</div>
            <div className="mt-3 flex items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
              {c.te ? <>
                <span className="text-xl">☎</span>{c.badTe && <span className="rounded bg-red-50 px-1.5 text-xs text-red-700">signalé faux</span>}
                <span className="text-lg font-medium">{c.te}</span>
                <a className="btn-primary ml-auto" href={`tel:${telHref(c.te)}`} onClick={() => navigator.clipboard?.writeText(c.te)}>📞 Appeler</a>
              </> : <span className="muted">Pas de numéro : passe par LinkedIn ou l'email</span>}
            </div>
            {c.t2 && <div className="muted mt-1 text-xs">Autre numéro : {c.t2}</div>}
            {c.em && <div className="mt-2 text-sm"><button type="button" className="btn-sm" onClick={() => navigator.clipboard?.writeText(c.em)}>✉ {c.em}</button></div>}
            <div className="label mt-4">Historique</div>
            {c.history.length || c.notion.length ? (
              <ul className="flex flex-col gap-1 text-sm">
                {[...c.history.map((h) => ({ d: h.date, el: <><span className="muted mr-2 text-xs">{fmtDate(h.date)}</span><b>{h.type}</b>{h.text && ` · ${h.text}`}</> })), ...c.notion.map((nn) => ({ d: nn.date, el: <><span className="muted mr-2 text-xs">{nn.date ? fmtDate(nn.date) : "—"}</span>Notion · <a className="link" href={nn.url} target="_blank" rel="noreferrer">{nn.title}</a></> }))].sort((p, q) => q.d.localeCompare(p.d)).map((x, k) => <li key={k} className="truncate">{x.el}</li>)}
              </ul>
            ) : <div className="muted text-sm">Aucun échange enregistré</div>}
            {c.nt && <><div className="label mt-3">Notes</div><div className="muted whitespace-pre-wrap text-sm">{c.nt}</div></>}
          </section>
          <section className="card">
            <div className="label">Note d'appel</div>
            <textarea id="sess-note" className="input min-h-24" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ce qui a été dit, prochaine étape…" autoFocus />
            <div className="label mt-3">Résultat <span className="muted font-normal">(touches 1 à 7)</span></div>
            <div className="grid gap-2 sm:grid-cols-2">
              {CALL_OUTCOME_ORDER.map((k) => <button key={k} type="button" disabled={pending} className={`rounded-md border-2 px-3 py-2 text-left text-sm ${STYLE[k]} ${k === "cb" && cb !== null ? "ring-2 ring-blue-200" : ""}`} onClick={() => outcome(k)}><span className="mr-2 rounded bg-white/70 px-1 text-xs text-zinc-500">{CALL_OUTCOMES[k].key}</span><b>{CALL_OUTCOMES[k].label}</b><small className="muted block">{HINT(settings)[k]}</small></button>)}
            </div>
            {cb !== null && (
              <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
                <div className="font-semibold text-[var(--navy)]">Rappeler {c.fn} {c.ln} le…</div>
                <div className="my-2 flex flex-wrap gap-1">{([[1, "Demain"], [2, "Dans 2 jours"], [7, "Dans 1 semaine"], [14, "Dans 2 semaines"], [30, "Dans 1 mois"]] as const).map(([d, l]) => <button key={d} type="button" className={`chip ${cb === addDays(todayISO(), d) ? "on" : ""}`} onClick={() => setCb(addDays(todayISO(), d))}>{l}</button>)}</div>
                <label className="flex items-center gap-2">Date <input type="date" className="input w-auto" value={cb} min={todayISO()} onChange={(e) => setCb(e.target.value)} /></label>
                <div className="muted mt-1 text-xs">Le contact sort de la session et ne reviendra dans tes COLD CALL PARTY !! qu'à partir de cette date.</div>
                <div className="mt-2 flex gap-2"><button type="button" className="btn-primary" disabled={pending} onClick={() => outcome("cb")}>Valider le rappel</button><button type="button" className="btn" onClick={() => setCb(null)}>Annuler</button></div>
              </div>
            )}
            {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
            <div className="muted mt-3 text-center text-xs">Échap pour quitter la session</div>
          </section>
        </div>
      )}
    </div>
  );
}

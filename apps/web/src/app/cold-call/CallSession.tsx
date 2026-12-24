"use client";
import PhoneIcon from "@/components/PhoneIcon";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CallRow } from "@/lib/queries/coldcall";
import { logCallOutcome, removeFromCallList } from "@/app/actions/coldcall";
import { polishCallNote } from "@/app/actions/ai";
import { CALL_OUTCOMES, CALL_OUTCOME_ORDER, addDays, telHref, type CallOutcome } from "@sbcrm/core";
import { fmtDate, todayISO } from "@/lib/format";
import VoiceDictation from "@/components/VoiceDictation";

const HINT: Record<CallOutcome, string> = {
  rdv: "→ RDV confirmé · retiré de la liste", disc: "→ appel loggué · reste dans la liste", int: "→ Ok pour RDV · reste dans la liste", nr: "→ appel loggué · reste dans la liste",
  cb: "choisir date et heure", no: "→ Not interested · retiré de la liste", bad: "→ numéro marqué faux · retiré de la liste (ou bascule sur le n° secondaire)",
};
const LI = <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect width="24" height="24" rx="4" fill="#0A66C2" /><path fill="#fff" d="M7.1 9.5h2.3V17H7.1zM8.2 6a1.35 1.35 0 1 1 0 2.7 1.35 1.35 0 0 1 0-2.7zM10.9 9.5h2.2v1h.1c.3-.6 1.1-1.2 2.2-1.2 2.4 0 2.8 1.6 2.8 3.6V17h-2.3v-3.6c0-.9 0-2-1.2-2s-1.4.9-1.4 1.9V17h-2.3z" /></svg>;

/**
 * COLD CALL PARTY !! : session d'appels plein écran. Numéro = lien tel: (appel direct sur mobile),
 * note dictée à la voix puis mise au propre par l'IA, résultat au clic ou aux touches 1 à 7, Échap pour quitter.
 */
/** Posters affichés au hasard au lancement sur mobile (apps/web/public/party/1..N.jpg). */
const PARTY_POSTERS = 5;

export default function CallSession({ items, enabled, aiOn }: { items: CallRow[]; enabled: boolean; aiOn: boolean }) {
  const router = useRouter();
  /** off → bouton ; intro (mobile) → affiche un des posters COLD CALL PARTY au hasard ; run → session d'appels */
  const [stage, setStage] = useState<"off" | "intro" | "run">("off");
  const [poster, setPoster] = useState(1);
  /** sur mobile : poster d'intro et pas de focus automatique sur la note (le clavier ne s'ouvre pas tout seul) */
  const [mobile, setMobile] = useState(false);
  const open = stage !== "off";
  const [i, setI] = useState(0); const [calls, setCalls] = useState(0); const [rdv, setRdv] = useState(0);
  const [note, setNote] = useState(""); const [interim, setInterim] = useState(""); const [cb, setCb] = useState<string | null>(null);
  const [err, setErr] = useState(""); const [toast, setToast] = useState("");
  const [pending, start] = useTransition(); const [polishing, startPolish] = useTransition();
  const c = items[i];
  const next = () => { setI((x) => x + 1); setNote(""); setInterim(""); setCb(null); setErr(""); };
  const launch = () => { const m = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches; setMobile(m); setPoster(1 + Math.floor(Math.random() * PARTY_POSTERS)); setStage(m ? "intro" : "run"); };
  const end = () => { setStage("off"); setI(0); setCalls(0); setRdv(0); setNote(""); setCb(null); router.refresh(); };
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
  const polish = () => { if (!c || !note.trim()) return; startPolish(async () => { const r = await polishCallNote(note, { contact: `${c.fn} ${c.ln}`, account: c.an }); if (r.ok) setNote(r.data); else setErr(r.error); }); };
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") { end(); return; }
      if (stage !== "run") return;
      const tag = (e.target as HTMLElement)?.tagName; if (tag === "TEXTAREA" || tag === "INPUT" || e.metaKey || e.ctrlKey) return;
      const oc = CALL_OUTCOME_ORDER.find((k) => CALL_OUTCOMES[k].key === e.key); if (oc) outcome(oc);
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });
  useEffect(() => { document.body.style.overflow = open ? "hidden" : ""; return () => { document.body.style.overflow = ""; }; }, [open]);
  if (!open) return <button type="button" className="btn-primary partybtn w-full justify-center sm:w-auto" disabled={!enabled} onClick={launch} title={enabled ? "" : "La session se lance sur ta propre liste"}>▶ COLD CALL PARTY !! ({items.length})</button>;
  const n = items.length;
  if (stage === "intro") return (
    <div className="party" role="dialog" aria-label="Cold call party">
      <div className="partyintro">
        {/* eslint-disable-next-line @next/next/no-img-element -- poster statique de public/party, taille connue */}
        <img src={`/party/${poster}.jpg`} alt="COLD CALL PARTY !" width={900} height={1600} />
        <div className="actions">
          <button type="button" className="go" onClick={() => setStage("run")}>▶ Lancer la session · {n} appel{n > 1 ? "s" : ""}</button>
          <button type="button" className="cancel" onClick={end}>Annuler</button>
        </div>
      </div>
    </div>
  );
  const li = c?.li ? (/^https?:\/\//.test(c.li) ? c.li : `https://${c.li}`) : "";
  return (
    <div className="party" role="dialog" aria-label="Cold call party">
      <div className="bar">
        <b className="whitespace-nowrap">COLD CALL PARTY !!</b><span className="whitespace-nowrap">{Math.min(i + 1, n)} / {n}</span>
        <div className="prog hidden sm:block"><i style={{ width: `${Math.round((i / n) * 100)}%` }} /></div>
        <span className="whitespace-nowrap">{calls} appel{calls > 1 ? "s" : ""} · {rdv} RDV</span>
        {toast && <span className="rounded-full bg-[var(--green)] px-2 py-0.5 text-xs font-medium text-[var(--navy)]">{toast}</span>}
        <span className="ml-auto flex gap-2">{c && <button type="button" onClick={next}>Passer ⏭</button>}<button type="button" onClick={end}>Terminer</button></span>
      </div>
      {!c ? (
        <div className="mx-auto mt-16 max-w-md text-center text-white"><div className="text-5xl">✓</div><h3 className="mt-2 text-xl font-semibold">Session terminée</h3><p className="opacity-80">{calls} appel{calls > 1 ? "s" : ""} loggué{calls > 1 ? "s" : ""} · {rdv} RDV fixé{rdv > 1 ? "s" : ""}</p><button type="button" className="btn-primary mt-4" onClick={end}>Retour à la liste</button></div>
      ) : (
        <div className="mx-auto grid max-w-[1400px] gap-4 p-3 sm:p-6 lg:grid-cols-[4fr_3fr]">
          <section className="pcard">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2><span>{c.fn} {c.ln}</span>{li && <a href={li} target="_blank" rel="noreferrer" className="inline-flex" title="Profil LinkedIn" aria-label="LinkedIn">{LI}</a>}</h2>
                <div className="muted mt-0.5 text-[14px]">{c.ti || "Poste non renseigné"} · <Link className="font-semibold text-[var(--navy)] hover:underline" href={`/comptes/${c.a}`}>{c.an}</Link></div>
              </div>
              <button type="button" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--green)] text-white hover:bg-[var(--red-soft)] hover:text-[var(--red)] disabled:opacity-60" disabled={pending} title="Dans ta liste d'appels — cliquer pour retirer (sans logguer d'appel) et passer au suivant" aria-label="Retirer de la liste d'appels" onClick={() => start(async () => { await removeFromCallList(c.id); next(); })}><PhoneIcon size={20} /></button>
            </div>
            <div className="phonebox">
              {c.te ? <>
                <span className="inline-flex text-[var(--green-dark)]"><PhoneIcon size={20} /></span><a className="num" href={`tel:${telHref(c.te)}`}>{c.te}</a>
                {c.badTe && <span className="pill pill-red">signalé faux</span>}
                <a className="btn-primary ml-auto" href={`tel:${telHref(c.te)}`}>📞 Appeler</a>
              </> : <span className="muted">Pas de numéro : passe par LinkedIn ou l'email</span>}
            </div>
            {c.t2 && <div className="muted mt-1.5 text-xs">Autre numéro : <a className="link" href={`tel:${telHref(c.t2.split(/[|;,]/)[0])}`}>{c.t2}</a></div>}
            <div className="mt-3 flex flex-wrap gap-2">
              {c.callbackDate && <span className={`pill ${c.due === "late" ? "pill-red" : "pill-warn"}`}>Rappel {fmtDate(c.callbackDate)}</span>}
              {c.origin && <span className="pill pill-ok" title="Contact d'une campaign Outreach">Outreach · {c.origin.campaignName} · étape {c.origin.step}</span>}
              {c.origin && <span className="pill pill-warn">{c.origin.windowEnd ? `Fenêtre jusqu'au ${fmtDate(c.origin.windowEnd)}` : "Fenêtre"} · essai {c.origin.attempts + 1}/{c.origin.maxAttempts}</span>}
            </div>
            {c.origin?.script && <><div className="lab">Script de la campaign</div><div className="whitespace-pre-wrap rounded-xl border border-[var(--green)] bg-[#f6fcf9] px-3 py-2 text-[13.5px]">{c.origin.script}</div></>}
            <div className="lab">Historique</div>
            {c.history.length || c.notion.length ? (
              <ul className="flex flex-col gap-1.5 text-[13.5px]">
                {[...c.history.map((h) => ({ d: h.date, el: <><span className="muted mr-2 text-xs">{fmtDate(h.date)}</span><b className="text-[var(--navy)]">{h.type}</b>{h.text && <span className="text-[var(--ink)]"> · {h.text}</span>}</> })), ...c.notion.map((nn) => ({ d: nn.date, el: <><span className="muted mr-2 text-xs">{nn.date ? fmtDate(nn.date) : "—"}</span><b className="text-[var(--navy)]">Notion</b> · <a className="link" href={nn.url} target="_blank" rel="noreferrer">{nn.title}</a></> }))].sort((p, q) => q.d.localeCompare(p.d)).map((x, k) => <li key={k} className="line-clamp-2">{x.el}</li>)}
              </ul>
            ) : <div className="muted text-[13.5px]">Aucun échange enregistré</div>}
            {c.nt && <><div className="lab">Notes du contact</div><div className="muted whitespace-pre-wrap text-[13px]">{c.nt}</div></>}
          </section>
          <section className="pcard">
            <div className="lab">Note d'appel</div>
            <textarea className="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ce qui a été dit, prochaine étape…" autoFocus={!mobile} aria-label="Note d'appel" />
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <VoiceDictation onText={(t) => setNote((v) => (v ? v.replace(/\s+$/, "") + " " : "") + t)} onInterim={setInterim} />
              {interim && <span className="dictating basis-full" aria-live="polite">{interim}</span>}
              <button type="button" className="micbtn ml-auto" disabled={!aiOn || polishing || !note.trim()} onClick={polish} title={aiOn ? "Reformuler la note dictée : ponctuation, orthographe, noms propres" : "IA désactivée (AI_PROVIDER)"}>{polishing ? "Mise au propre…" : "✦ Mettre au propre"}</button>
            </div>
            <div className="lab">Résultat <span className="muted font-normal">touches 1 à 7</span></div>
            <div className="grid grid-cols-2 gap-2">
              {CALL_OUTCOME_ORDER.map((k) => <button key={k} type="button" disabled={pending} className={`oc oc-${k} ${k === "cb" && cb !== null ? "sel" : ""}`} onClick={() => outcome(k)}><b>{CALL_OUTCOMES[k].label}</b><small>{HINT[k]}</small></button>)}
            </div>
            {cb !== null && (
              <div className="mt-3 rounded-xl border border-[#cfe0f2] bg-[var(--blue-soft)] p-3 text-sm">
                <div className="font-semibold text-[var(--navy)]">Rappeler {c.fn} {c.ln} le…</div>
                <div className="my-2 flex flex-wrap gap-1">{([[1, "Demain"], [2, "Dans 2 jours"], [7, "Dans 1 semaine"], [14, "Dans 2 semaines"], [30, "Dans 1 mois"]] as const).map(([d, l]) => <button key={d} type="button" className={`chip ${cb === addDays(todayISO(), d) ? "on" : ""}`} onClick={() => setCb(addDays(todayISO(), d))}>{l}</button>)}</div>
                <label className="flex items-center gap-2">Date <input type="date" className="input w-auto" value={cb} min={todayISO()} onChange={(e) => setCb(e.target.value)} /></label>
                <div className="mt-2 flex gap-2"><button type="button" className="btn-primary" disabled={pending} onClick={() => outcome("cb")}>Valider le rappel</button><button type="button" className="btn" onClick={() => setCb(null)}>Annuler</button></div>
              </div>
            )}
            {err && <p className="mt-2 text-sm text-[var(--red)]">{err}</p>}
            <div className="muted mt-4 text-center text-xs">Échap pour quitter la session</div>
          </section>
        </div>
      )}
    </div>
  );
}

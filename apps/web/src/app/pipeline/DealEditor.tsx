"use client";
import { useState, useTransition } from "react";
import { PIPE_STAGES, QUARTERS, STAGE_DEFAULT, fmtK, historyLabel, type PipeSettings } from "@sbcrm/core";
import Modal from "@/components/Modal";
import AccountPicker from "@/components/AccountPicker";
import { useIndex } from "@/components/useIndex";
import { saveDeal } from "@/app/actions/pipeline";
import { fmtDate, ownerName } from "@/lib/format";
import type { DealRow } from "@/lib/queries/pipeline";

type Ct = { id: string; fn: string; ln: string; a: string; kp: boolean; ti: string };
const amt = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));

/** Éditeur de deal (§5.5) : création et édition, validations, contacts du compte, historique (12 dernières entrées), suppression annulable. */
export default function DealEditor({ me, deal, users, settings, years, onClose, onSaved, onDelete }: { me: string; deal: DealRow | null; users: { code: string; name: string }[]; settings: PipeSettings; years: string[]; onClose: () => void; onSaved: (msg: string) => void; onDelete: (d: DealRow) => void }) {
  const [pending, start] = useTransition(); const [err, setErr] = useState("");
  const [name, setName] = useState(deal?.name ?? "");
  const [acc, setAcc] = useState<{ id: string; name: string } | null>(deal?.accountId ? { id: deal.accountId, name: deal.accountName } : null);
  const [stage, setStage] = useState(deal?.stage ?? STAGE_DEFAULT);
  const [ps, setPs] = useState(amt(deal?.ps ?? null)); const [arr, setArr] = useState(amt(deal?.arr ?? null));
  const curYear = new Date().getFullYear();
  const [year, setYear] = useState(deal?.year ? String(deal.year) : String(curYear)); const [quarter, setQuarter] = useState(deal?.quarter ?? "");
  const [owner, setOwner] = useState(deal ? deal.owner : "");
  const [notes, setNotes] = useState(deal?.notes ?? "");
  const [contactIds, setContactIds] = useState<string[]>(deal?.contactIds ?? []);
  const [q, setQ] = useState("");
  const { rows: allContacts } = useIndex<Ct>("/api/contacts/index");
  const yearOpts = [...new Set([...Object.keys(settings.objectives), String(curYear), String(curYear + 1), ...(deal?.year ? [String(deal.year)] : []), ...years.filter((y) => y !== "all"), year])].filter(Boolean).sort();
  // contacts du compte : key people d'abord (niveau hiérarchique), puis nom
  const accContacts = acc ? allContacts.filter((c) => c.a === acc.id).sort((x, y) => Number(y.kp) - Number(x.kp) || `${x.ln} ${x.fn}`.localeCompare(`${y.ln} ${y.fn}`, "fr")) : [];
  const chosen = contactIds.map((id) => allContacts.find((c) => c.id === id)).filter(Boolean) as Ct[];
  const hits = q.trim() ? accContacts.filter((c) => !contactIds.includes(c.id) && `${c.fn} ${c.ln} ${c.ti}`.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : accContacts.filter((c) => !contactIds.includes(c.id)).slice(0, 8);

  const submit = () => {
    setErr("");
    if (!name.trim()) { setErr("Donne un nom au deal"); return; }
    if (!quarter || !year) { setErr("Indique la signature prévue : trimestre et année"); return; }
    start(async () => {
      const r = await saveDeal({ id: deal?.id, name, accountId: acc?.id ?? null, owner: owner || (deal ? "" : ""), stage, year, quarter, ps, arr, notes, contactIds });
      if (!r.ok) { setErr(r.error); return; }
      onSaved(deal ? "Deal enregistré" : "Deal créé");
    });
  };
  return (
    <Modal label={deal ? "Modifier le deal" : "Nouveau deal"} title={deal ? deal.name : "Nouveau deal"} sub={deal ? `${deal.accountName || "à rattacher"} · ${deal.owner ? ownerName(deal.owner) : "sans owner"} · modifié le ${fmtDate(new Date(deal.updatedAt))}` : "Opportunité commerciale : licences (ARR) et / ou prestations (PS), montants en k€"} onClose={onClose} width="max-w-2xl"
      footer={<div className="flex w-full flex-wrap items-center gap-2">{deal && <button type="button" className="btn-danger" disabled={pending} onClick={() => onDelete(deal)}>Supprimer le deal</button>}<span className="flex-1" />{err && <span className="text-sm text-[var(--red)]">{err}</span>}<button type="button" className="btn" onClick={onClose}>Annuler</button><button type="button" className="btn-primary" disabled={pending} onClick={submit}>{pending ? "Enregistrement…" : deal ? "Enregistrer" : "Créer le deal"}</button></div>}>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="fld md:col-span-2"><span>Nom du deal *</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Pilote FR + DE" autoFocus aria-label="Nom du deal" /></label>
        <div className="fld md:col-span-2"><span>Compte</span><div className="flex flex-wrap items-center gap-2"><AccountPicker value={acc?.id ?? null} name={acc?.name} onPick={(id, n) => setAcc({ id, name: n })} placeholder="Rechercher un compte…" />{acc && <button type="button" className="btn-sm" onClick={() => { setAcc(null); setContactIds([]); }}>Détacher</button>}{!acc && <span className="pill pill-warn">à rattacher</span>}</div></div>
        <div className="fld md:col-span-2"><span>Étape</span><div className="stageradios" role="radiogroup" aria-label="Étape">{PIPE_STAGES.map((s) => <label key={s.id} className={stage === s.id ? "on" : ""} style={stage === s.id ? { borderColor: s.color, background: s.color + "33" } : undefined}><input type="radio" name="stage" value={s.id} checked={stage === s.id} onChange={() => setStage(s.id)} /><span className="dot" style={{ background: s.color }} />{s.label} <small>{Math.round((settings.probabilities[s.id] ?? 0) * 100)} %</small></label>)}</div></div>
        <label className="fld"><span>PS (k€)</span><input className="input" inputMode="decimal" value={ps} onChange={(e) => setPs(e.target.value)} placeholder="ex. 70" aria-label="PS en k€" /></label>
        <label className="fld"><span>ARR (k€)</span><input className="input" inputMode="decimal" value={arr} onChange={(e) => setArr(e.target.value)} placeholder="ex. 45" aria-label="ARR en k€" /></label>
        <div className="fld"><span>Signature prévue *</span><div className="flex gap-2"><select className="input" value={quarter} onChange={(e) => setQuarter(e.target.value)} aria-label="Trimestre"><option value="">Trimestre…</option>{QUARTERS.map((x) => <option key={x} value={x}>{x}</option>)}</select><select className="input" value={year} onChange={(e) => setYear(e.target.value)} aria-label="Année">{yearOpts.map((y) => <option key={y} value={y}>{y}</option>)}</select></div></div>
        <label className="fld"><span>Owner</span><select className="input" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Owner"><option value="">{deal ? "— (aucun)" : `— (par défaut : owner du compte, sinon ${ownerName(me)})`}</option>{users.map((u) => <option key={u.code} value={u.code}>{u.name || ownerName(u.code)}</option>)}</select></label>
        <label className="fld md:col-span-2"><span>Commentaire</span><textarea className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Commentaire" /></label>
        <div className="fld md:col-span-2"><span>Contacts liés {acc ? `(${accContacts.length} au compte)` : ""}</span>
          {chosen.length > 0 && <div className="mb-1 flex flex-wrap gap-1">{chosen.map((c) => <span key={c.id} className="chip on">{c.fn} {c.ln}<button type="button" className="ml-1" onClick={() => setContactIds((v) => v.filter((x) => x !== c.id))} aria-label={`Retirer ${c.fn} ${c.ln}`}>×</button></span>)}</div>}
          {acc ? <><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ajouter un contact du compte…" aria-label="Ajouter un contact" />
            {hits.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{hits.map((c) => <button key={c.id} type="button" className="chip" onClick={() => { setContactIds((v) => [...v, c.id]); setQ(""); }}>{c.kp ? "★ " : ""}{c.fn} {c.ln}{c.ti ? <span className="muted"> · {c.ti.slice(0, 30)}</span> : null}</button>)}</div>}</> : <div className="muted text-xs">Choisis d’abord un compte.</div>}
        </div>
        {deal && deal.history.length > 0 && <div className="md:col-span-2"><div className="lab mb-1">Historique</div><ul className="dealhist">{deal.history.map((h, i) => { const l = historyLabel(h); return <li key={i}><span className="muted">{fmtDate(new Date(h.at))}</span><span>{l.text}{l.from || l.to ? <>{l.from} → <b>{l.to}</b></> : null}</span><span className="muted">{ownerName(h.by) || h.by}</span></li>; })}</ul></div>}
        {deal && <div className="muted text-xs md:col-span-2">Pondéré avec l’étape actuelle : {fmtK((deal.arr ?? 0) * (settings.probabilities[stage] ?? 0)) || "0 k€"} ARR · {fmtK((deal.ps ?? 0) * (settings.probabilities[stage] ?? 0)) || "0 k€"} PS</div>}
      </div>
    </Modal>
  );
}

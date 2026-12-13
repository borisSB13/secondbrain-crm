"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import ValuePicker from "./ValuePicker";
import type { ValueItem } from "@/lib/config";
import { REGIONS } from "@sbcrm/core";
import type { FieldValues } from "@/lib/queries/accounts";
import { setAccountField, type InlineField } from "@/app/actions/accounts";
import { relDate } from "@/lib/format";

export type AccountHead = {
  id: string; name: string; region: string; country: string; ownerCode: string; isTarget: boolean; isQualified: boolean; isStub: boolean; employees: number | null; fieldReps: number | null;
  segment: string; status: string; industry: string; crmInPlace: string; nbaTool: string; rfpTool: string; voiceReporting: string; marketingTool: string; notes: string;
  nContacts: number; nRdv: number; last: { date: string; source: string };
};

/** En-tête de la fiche compte (artefact d'origine) : étoile, nom, statut, owner, puis métadonnées éditables en ligne, enregistrées champ par champ. */
export default function AccountHeader({ a, cfg, values, children }: { a: AccountHead; cfg: { acc: ValueItem[]; users: { code: string; name: string }[] }; values: FieldValues; children?: React.ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const save = (field: InlineField, value: string | boolean | number | null) => start(async () => { const r = await setAccountField(a.id, field, value); setErr(r.ok ? "" : r.error); if (r.ok) router.refresh(); });
  const st = cfg.acc.find((v) => v.value === a.status);
  const toQualify = a.isStub && !a.isQualified;
  return (
    <section className="card">
      <div className="acchead">
        <button type="button" className={`star text-[20px] ${a.isTarget ? "on" : ""}`} aria-label="Top target" aria-pressed={a.isTarget} title="Top target" onClick={() => save("isTarget", !a.isTarget)}>★</button>
        <h1 className="text-[22px] font-semibold text-[var(--navy)]">{a.name}</h1>
        <select className={`ps ${st?.color ?? "s-grey"}`} style={{ width: "auto", minWidth: 120 }} aria-label="Statut" value={a.status} onChange={(e) => save("status", e.target.value)}>{(st ? cfg.acc : [{ value: a.status, label: a.status }, ...cfg.acc]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        <select className={`os ${a.ownerCode ? "" : "none"}`} style={{ width: "auto", minWidth: 120 }} aria-label="Owner" value={a.ownerCode} onChange={(e) => save("ownerCode", e.target.value)}>{cfg.users.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}<option value="">Non attribué</option></select>
        {toQualify && <><span className="pill pill-warn" title="Compte créé automatiquement par un import : renseigne l'industrie et l'owner, ou marque-le comme qualifié">à qualifier</span><button type="button" className="btn-sm" onClick={() => save("isQualified", true)}>✓ Marquer comme qualifié</button></>}
        <span className="spacer" />
        {children}
        <span className="meta">{a.nContacts} contacts · {a.nRdv} RDV confirmés{a.last.date ? ` · dernière interaction ${relDate(a.last.date)} (${a.last.source})` : ""}</span>
      </div>
      <div className="fields">
        <Text label="Nom du compte" value={a.name} onCommit={(v) => { if (v.trim()) save("name", v.trim()); }} />
        <div className="fld"><label htmlFor="af-region">Région</label><select id="af-region" className="input" value={a.region} onChange={(e) => save("region", e.target.value)}>{[...new Set(["", ...REGIONS, a.region])].map((r) => <option key={r} value={r}>{r || "—"}</option>)}</select></div>
        <Pick label="Pays" value={a.country} options={values.country} closed onChange={(v) => save("country", v)} />
        <Pick label="Industrie" value={a.industry} options={values.industry} closed onChange={(v) => save("industry", v)} />
        <Text label="Employés" value={a.employees == null ? "" : String(a.employees)} numeric onCommit={(v) => save("employees", v ? parseInt(v, 10) : null)} />
        <Text label="Reps / forces de vente" value={a.fieldReps == null ? "" : String(a.fieldReps)} numeric onCommit={(v) => save("fieldReps", v ? parseInt(v, 10) : null)} />
        <Text label="Rx / OTC" value={a.segment} onCommit={(v) => save("segment", v)} />
        <Pick label="CRM" value={a.crmInPlace} options={values.crmInPlace} onChange={(v) => save("crmInPlace", v)} />
        <Pick label="NBA" value={a.nbaTool} options={values.nbaTool} onChange={(v) => save("nbaTool", v)} />
        <Pick label="Tender (RFP)" value={a.rfpTool} options={values.rfpTool} onChange={(v) => save("rfpTool", v)} />
        <Pick label="Visit reports" value={a.voiceReporting} options={values.voiceReporting} onChange={(v) => save("voiceReporting", v)} />
        <Pick label="Marketing" value={a.marketingTool} options={values.marketingTool} onChange={(v) => save("marketingTool", v)} />
        <div className="fld wide"><label htmlFor="af-notes">Notes compte</label><Area id="af-notes" value={a.notes} onCommit={(v) => save("notes", v)} /></div>
      </div>
      {(err || pending) && <div className={`mt-2 text-xs ${err ? "text-[var(--red)]" : "muted"}`}>{err || "Enregistrement…"}</div>}
    </section>
  );
}

function Pick({ label, value, options, closed, onChange }: { label: string; value: string; options: { value: string; count: number }[]; closed?: boolean; onChange: (v: string) => void }) {
  return <div className="fld"><label>{label}</label><ValuePicker label={label} value={value} options={options} closed={closed} onChange={onChange} /></div>;
}

function Text({ label, value, numeric, onCommit }: { label: string; value: string; numeric?: boolean; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const id = "af-" + label.replace(/\W+/g, "-").toLowerCase();
  const commit = () => { const nv = numeric ? v.replace(/\D/g, "") : v; if (nv !== value) onCommit(nv); else setV(value); };
  return <div className="fld"><label htmlFor={id}>{label}</label><input id={id} className="input" inputMode={numeric ? "numeric" : undefined} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setV(value); (e.target as HTMLInputElement).blur(); } }} /></div>;
}

function Area({ id, value, onCommit }: { id: string; value: string; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <textarea id={id} className="input min-h-14" rows={2} placeholder="Contexte, organisation, prochaines étapes" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== value) onCommit(v); }} />;
}

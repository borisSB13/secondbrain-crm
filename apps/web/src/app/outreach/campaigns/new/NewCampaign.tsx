"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { TemplateRow } from "@/lib/outreach/queries";
import type { Selection, SelectRow } from "@/lib/outreach/select";
import type { EventItem, ValueItem } from "@/lib/config";
import { SENDER_LABELS, PARTICIPATION_LABELS, type OutreachCriteria, type OutreachSender } from "@sbcrm/core";
import { previewSelection, createCampaign } from "@/app/actions/outreach";
import MultiSelect from "@/components/MultiSelect";
import ContactPicker from "@/components/ContactPicker";
import { fmtDate } from "@/lib/format";

type Facets = { countries: { value: string; count: number }[]; industries: { value: string; count: number }[]; accounts: { id: string; name: string; kp: number }[] };
type Lists = { acc: ValueItem[]; jc: ValueItem[]; ct: ValueItem[]; users: { code: string; name: string }[] };
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Nouvelle campaign : template, expéditeur, nom, démarrage ; prospects du CRM par critères (ET) avec aperçu
 * recalculé à chaque changement (nombre, liste, exclus d'office), décochage un par un et ajout à la main.
 */
export default function NewCampaign({ templates, templateId, events, facets, lists, today: serverToday }: { templates: TemplateRow[]; templateId: string; events: EventItem[]; facets: Facets; lists: Lists; today: string }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [tpl, setTpl] = useState(templateId || templates[0]?.id || "");
  const [sender, setSender] = useState<OutreachSender>("owner"); const [name, setName] = useState(""); const [startDate, setStartDate] = useState(serverToday || today());
  const [c, setC] = useState<OutreachCriteria>({ lastContact: "any", months: 6, participation: "all", keyPeople: false });
  const [sel, setSel] = useState<Selection | null>(null); const [loading, setLoading] = useState(true); const [err, setErr] = useState("");
  const [showAll, setShowAll] = useState(false);
  const seq = useRef(0);
  const t = templates.find((x) => x.id === tpl);
  const set = (patch: Partial<OutreachCriteria>) => { setLoading(true); setC((x) => ({ ...x, ...patch })); };
  // aperçu recalculé (avec un léger délai) à chaque changement de critères
  useEffect(() => {
    const n = ++seq.current;
    const h = setTimeout(async () => { const r = await previewSelection(c); if (n !== seq.current) return; setLoading(false); if (r.error) setErr(r.error); else { setErr(""); setSel(r); } }, 350);
    return () => clearTimeout(h);
  }, [c]);
  const stale = sel !== null && loading;
  const toggle = (id: string) => { const ex = new Set(c.excludedIds ?? []); if (ex.has(id)) ex.delete(id); else ex.add(id); set({ excludedIds: [...ex] }); };
  const addManual = (id: string) => { if (!id) return; const m = new Set(c.manualIds ?? []); m.add(id); const ex = new Set(c.excludedIds ?? []); ex.delete(id); set({ manualIds: [...m], excludedIds: [...ex] }); };
  const removeManual = (id: string) => set({ manualIds: (c.manualIds ?? []).filter((x) => x !== id) });
  const create = () => start(async () => { const r = await createCampaign({ templateId: tpl, sender, name, startDate, criteria: c }); if (!r.ok) { setErr(r.error); return; } router.push(`/outreach/campaigns/${r.id}?nouvelle=1`); });
  const rows = sel?.rows ?? []; const excludedSet = new Set(c.excludedIds ?? []);
  const shown = showAll ? rows : rows.slice(0, 25);
  const retained = rows.filter((r) => !excludedSet.has(r.id)).length;
  const byOwner = rows.reduce<Record<string, number>>((m, r) => { if (!excludedSet.has(r.id)) m[r.ao] = (m[r.ao] ?? 0) + 1; return m; }, {});
  const opt = (v: { value: string; count?: number }) => ({ value: v.value, label: v.value || "(vide)", count: v.count });
  const chip = (on: boolean) => `ocrit ${on ? "on" : ""}`;
  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-xl font-bold text-[var(--navy)]">Nouvelle campaign</h2><span className="flex-1" /><Link href="/outreach/campaigns" className="btn-sm">Fermer</Link></div>
      <div className="mt-3 grid gap-3 md:grid-cols-4">
        <div><label className="label">1. Template de départ</label><select className="input" value={tpl} onChange={(e) => setTpl(e.target.value)} aria-label="Template de départ">{templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>{t?.anchor && <div className="muted mt-1 text-xs">Calé sur {t.anchor.label || "l'évènement"} du {fmtDate(t.anchor.date)} : les jours sont comptés depuis cette date.</div>}</div>
        <div><label className="label">Envoyé depuis</label><select className="input" value={sender} onChange={(e) => setSender(e.target.value as OutreachSender)} aria-label="Envoyé depuis">{(Object.keys(SENDER_LABELS) as OutreachSender[]).map((k) => <option key={k} value={k}>{SENDER_LABELS[k]}</option>)}</select>{sender === "LO" && <div className="muted mt-1 text-xs">Lola n&apos;a pas de LinkedIn : ses étapes LinkedIn partent du compte du propriétaire du contact.</div>}</div>
        <div><label className="label">Nom (facultatif)</label><input className="input" aria-label="Nom (facultatif)" value={name} onChange={(e) => setName(e.target.value)} placeholder="Sinon : template + critères" /></div>
        <div><label className="label">Démarrage</label><input type="date" className="input" aria-label="Démarrage" value={startDate} min={serverToday || today()} onChange={(e) => setStartDate(e.target.value)} />{t?.anchor && <div className="muted mt-1 text-xs">Les étapes avant l&apos;évènement déjà passées sont sautées.</div>}</div>
      </div>

      <div className="mt-4 rounded-xl border border-[var(--green)] p-4">
        <div className="flex flex-wrap items-center gap-2"><b>2. Prospects de la campaign</b><span className="muted text-sm">Les contacts sont ceux du CRM. Tous les critères renseignés doivent être remplis.</span></div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="w-28 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">Évènement</span>
          <select className={`input w-auto ${c.eventId ? "border-[var(--navy)] bg-[var(--blue-soft)]" : ""}`} value={c.eventId ?? ""} onChange={(e) => set({ eventId: e.target.value || undefined })} aria-label="Évènement"><option value="">Aucun</option>{events.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</select>
          {c.eventId && <span className="seg">{(Object.keys(PARTICIPATION_LABELS) as NonNullable<OutreachCriteria["participation"]>[]).map((k) => <button key={k} type="button" className={(c.participation ?? "all") === k ? "on" : ""} onClick={() => set({ participation: k })}>{PARTICIPATION_LABELS[k]}</button>)}</span>}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="w-28 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">Dernier échange</span>
          <select className={`input w-auto ${c.lastContact && c.lastContact !== "any" ? "border-[var(--navy)] bg-[var(--blue-soft)]" : ""}`} value={c.lastContact ?? "any"} onChange={(e) => set({ lastContact: e.target.value as OutreachCriteria["lastContact"] })} aria-label="Dernier échange"><option value="any">Indifférent</option><option value="never">Jamais contactés</option><option value="never_or_months">Jamais contactés, ou pas depuis X mois</option></select>
          {c.lastContact === "never_or_months" && <><input type="number" className="input w-16" min={1} max={60} value={c.months ?? 6} onChange={(e) => set({ months: Math.max(1, Number(e.target.value) || 6) })} aria-label="Mois" /><span className="muted">mois</span></>}
          <span className="muted text-xs">d&apos;après le « Dernier échange » du CRM : interactions, cold calls, Gmail, notes Notion, campaigns</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="w-28 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">Comptes</span>
          <MultiSelect label="Sociétés" allLabel="Toutes sociétés" unit="sociétés" options={facets.accounts.map((a) => ({ value: a.id, label: a.name, count: a.kp }))} value={c.accountIds ?? []} onChange={(v) => set({ accountIds: v })} width="w-72" />
          <MultiSelect label="Pays" allLabel="Tous pays" unit="pays" options={facets.countries.map(opt)} value={c.countries ?? []} onChange={(v) => set({ countries: v })} />
          <MultiSelect label="Statut du compte" allLabel="Tous statuts" unit="statuts" options={lists.acc.map((v) => ({ value: v.value, label: v.label }))} value={c.accountStatuses ?? []} onChange={(v) => set({ accountStatuses: v })} />
          <MultiSelect label="Industrie" allLabel="Toutes industries" unit="industries" options={facets.industries.map(opt)} value={c.industries ?? []} onChange={(v) => set({ industries: v })} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="w-28 text-[11.5px] font-semibold uppercase tracking-wide text-[var(--muted)]">Contacts</span>
          <button type="button" className={chip(!!c.keyPeople)} onClick={() => set({ keyPeople: !c.keyPeople })}>Key people ★ : <b>{c.keyPeople ? "oui" : "tous"}</b></button>
          <MultiSelect label="Catégorie de poste" allLabel="Toutes catégories" unit="catégories" options={lists.jc.map((v) => ({ value: v.value, label: v.label }))} value={c.jobCategories ?? []} onChange={(v) => set({ jobCategories: v })} />
          <MultiSelect label="Propriétaire" allLabel="Tous" unit="propriétaires" options={lists.users.map((u) => ({ value: u.code, label: u.name }))} value={c.owners ?? []} onChange={(v) => set({ owners: v })} width="w-40" />
          <MultiSelect label="Statut du contact" allLabel="Tous statuts" unit="statuts" options={lists.ct.map((v) => ({ value: v.value, label: v.label }))} value={c.contactStatuses ?? []} onChange={(v) => set({ contactStatuses: v })} />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="rounded-[10px] border border-[var(--line)] bg-[#f8fafc] px-3 py-2 text-sm">{loading && !sel ? "Calcul…" : <>{stale && <span className="muted">(recalcul…) </span>}<b>{rows.length} contact{rows.length > 1 ? "s" : ""}</b> correspond{rows.length > 1 ? "ent" : ""} · <b className="text-[var(--green-dark)]">{retained} retenu{retained > 1 ? "s" : ""}</b> · {sel?.excluded.length ?? 0} exclu{(sel?.excluded.length ?? 0) > 1 ? "s" : ""} d&apos;office</>}</span>
          {Object.entries(byOwner).map(([o, n]) => <span key={o} className="chip">{o === "BL" ? "Boris" : o === "PM" ? "Paul" : o || "—"} : {n}</span>)}
          <span className="flex-1" />
          <span className="muted text-sm">Ajouter à la main :</span>
          <ContactPicker onPick={addManual} exclude={new Set(c.manualIds ?? [])} ariaLabel="Ajouter un contact à la main" className="w-72" />
        </div>
        {err && <p className="mt-2 text-sm text-[var(--red)]">{err}</p>}
        <div className="mt-3 overflow-x-auto rounded-[10px] border border-[var(--line)]">
          <table className="w-full border-collapse text-sm">
            <thead><tr><th className="w-9 px-2 py-2"><input type="checkbox" className="accent-[var(--green)]" checked={rows.length > 0 && retained === rows.length} onChange={(e) => set({ excludedIds: e.target.checked ? [] : rows.filter((r) => !r.manual).map((r) => r.id) })} aria-label="Tout cocher" /></th><th className="px-2 py-2">Contact</th><th className="px-2 py-2">Compte</th><th className="px-2 py-2">Pays</th><th className="px-2 py-2">Statut compte</th><th className="px-2 py-2">Dernier échange</th><th className="px-2 py-2">Email</th><th className="px-2 py-2">LinkedIn</th><th className="px-2 py-2"></th></tr></thead>
            <tbody>
              {shown.map((r: SelectRow) => (
                <tr key={r.id} className={r.manual ? "bg-[#f6fcf9]" : ""}>
                  <td className="px-2 py-1.5"><input type="checkbox" className="accent-[var(--green)]" checked={!excludedSet.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Retenir ${r.fn} ${r.ln}`} /></td>
                  <td className="px-2 py-1.5"><b>{r.fn} {r.ln}</b> {r.manual && <span className="pill pill-ok">ajouté à la main</span>} {r.kp && <span className="star on text-[12px]">★</span>}<div className="muted text-xs">{r.ti}</div></td>
                  <td className="px-2 py-1.5">{r.an}</td><td className="px-2 py-1.5">{r.co}</td><td className="px-2 py-1.5">{r.ast}</td>
                  <td className="muted px-2 py-1.5">{r.last ? `${fmtDate(r.last)} · ${r.lastSrc}` : "Jamais contacté"}</td>
                  <td className="px-2 py-1.5">{r.em ? "✓" : <span className="pill pill-red">—</span>}</td><td className="px-2 py-1.5">{r.li ? "✓" : <span className="pill pill-warn">—</span>}</td>
                  <td className="px-2 py-1.5 text-right">{r.manual ? <button type="button" className="btn-sm" onClick={() => removeManual(r.id)}>Retirer</button> : <span className="muted text-xs">{r.ao}</span>}</td>
                </tr>
              ))}
              {!rows.length && !loading && <tr><td colSpan={9} className="muted px-3 py-5 text-center">Aucun contact : choisis des critères ou ajoute des contacts à la main.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="muted mt-2 flex flex-wrap items-center gap-3 text-xs">
          <span>{shown.length} sur {rows.length}{rows.length > 25 && <> · <button type="button" className="underline" onClick={() => setShowAll(!showAll)}>{showAll ? "Réduire" : "Afficher tout"}</button></>}</span>
          {excludedSet.size > 0 && <span>{excludedSet.size} décoché{excludedSet.size > 1 ? "s" : ""}</span>}
        </div>
        {!!sel?.excluded.length && <details className="mt-2"><summary className="cursor-pointer text-sm"><b>{sel.excluded.length} exclu{sel.excluded.length > 1 ? "s" : ""} d&apos;office</b> <span className="muted">(non modifiable ici)</span></summary><ul className="muted mt-1 text-xs">{sel.excluded.map((e) => <li key={e.id}>{e.name} : {e.reason}</li>)}</ul></details>}
      </div>
      <p className="muted mt-3 text-sm">3. À la création, la campaign copie le template : tu ajustes ensuite étapes, textes et écarts, puis tu la lances. Le template ne change pas. Les critères sont gardés sur la campaign.</p>
      <div className="mt-2"><button type="button" className="btn-primary" disabled={pending || !tpl || !retained} onClick={create}>Créer la campaign avec {retained} prospect{retained > 1 ? "s" : ""} et ajuster les étapes</button></div>
    </section>
  );
}

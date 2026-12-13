"use client";
import { openContact } from "./openContact";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { norm, STATUS_RANK } from "@sbcrm/core";
import type { ValueItem } from "@/lib/config";
import { colorOf, relDate } from "@/lib/format";
import { setContactField, toggleKeyPeople } from "@/app/actions/contacts";
import CallListButton from "./CallListButton";
import NewContactModal, { type ContactCfg } from "./NewContactModal";
import OrgChart, { type OrgContact } from "./OrgChart";
import AccountTimeline, { type TlIx, type TlNote } from "./AccountTimeline";

export type BodyContact = { id: string; name: string; title: string; jobCategory: string; status: string; isKeyPeople: boolean; phone: string; badPhone: boolean; onCallList: boolean; managerId: string | null; nIx: number; last: string; nNotes: number };

/** Corps de la fiche compte : organigramme (optionnel, pleine largeur), puis contacts à gauche et fil interactions + Notion à droite. */
export default function AccountBody({ accountId, accountName, contacts, interactions, notes, cfg, me, types, notionToolbar, aside }: { accountId: string; accountName?: string; contacts: BodyContact[]; interactions: TlIx[]; notes: TlNote[]; cfg: ContactCfg; me: string; types: string[]; notionToolbar?: React.ReactNode; aside?: React.ReactNode }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [orgOn, setOrgOn] = useState(false); const [creating, setCreating] = useState(false);
  const [q, setQ] = useState(""); const [st, setSt] = useState("");
  const jcLabel = (v: string) => cfg.jc.find((x) => x.value === v)?.label ?? v;
  const counts = useMemo(() => { const m = new Map<string, number>(); for (const c of contacts) m.set(c.status, (m.get(c.status) ?? 0) + 1); return m; }, [contacts]);
  const list = useMemo(() => {
    const nq = norm(q);
    return contacts.filter((c) => (!st || c.status === st) && (!nq || norm(`${c.name} ${c.title} ${jcLabel(c.jobCategory)}`).includes(nq)))
      .sort((x, y) => (y.isKeyPeople ? 1 : 0) - (x.isKeyPeople ? 1 : 0) || (STATUS_RANK[y.status] ?? 2) - (STATUS_RANK[x.status] ?? 2) || (y.last || "").localeCompare(x.last || "") || x.name.localeCompare(y.name, "fr"));
  }, [contacts, q, st]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctColor = (s: string) => colorOf(cfg.ct.find((x) => x.value === s)?.color);
  const orgContacts: OrgContact[] = contacts.map((c) => ({ id: c.id, name: c.name, title: c.title, team: c.jobCategory ? jcLabel(c.jobCategory) : "Non renseignée", statusColor: ctColor(c.status), managerId: c.managerId }));
  const setStatus = (c: BodyContact, v: string) => start(async () => { await setContactField(c.id, "status", v); router.refresh(); });
  const star = (c: BodyContact) => start(async () => { await toggleKeyPeople(c.id); router.refresh(); });
  return (
    <>
      {orgOn && contacts.length > 0 && <OrgChart contacts={orgContacts} onClose={() => setOrgOn(false)} />}
      {creating && <NewContactModal cfg={cfg} accountId={accountId} onClose={() => setCreating(false)} onCreated={() => router.refresh()} />}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="card min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Contacts <span className="muted text-sm font-normal">{contacts.length}</span></h2><span className="flex-1" />
            {contacts.length > 0 && <button type="button" className={orgOn ? "btn-sm btn-primary" : "btn-sm"} title="Afficher l'organigramme du compte" onClick={() => setOrgOn(!orgOn)}>⊞ Organigramme</button>}
            <button type="button" className="btn-sm btn-primary" onClick={() => setCreating(true)}>+ Contact</button>
          </div>
          {contacts.length ? (
            <>
              <div className="stbar">{cfg.ct.filter((s) => counts.get(s.value)).map((s) => <span key={s.value} style={{ width: `${((counts.get(s.value) ?? 0) / contacts.length) * 100}%`, background: colorOf(s.color) }} title={`${s.label} : ${counts.get(s.value)}`} />)}</div>
              <div className="mb-2 flex flex-wrap gap-2">
                <input type="search" className="input max-w-xs" placeholder="Nom, poste" aria-label="Filtrer les contacts" value={q} onChange={(e) => setQ(e.target.value)} />
                <select className="input w-auto" aria-label="Statut" value={st} onChange={(e) => setSt(e.target.value)}><option value="">Tous statuts</option>{cfg.ct.filter((s) => counts.get(s.value)).map((s) => <option key={s.value} value={s.value}>{s.label} ({counts.get(s.value)})</option>)}</select>
              </div>
              <div className="overflow-x-auto rounded-[10px] border border-[var(--line)]">
                <table className="w-full min-w-[720px] text-sm md:min-w-0">
                  <thead><tr><th>Nom</th><th>Poste</th><th>Catégorie</th><th>Statut</th><th>Dernier contact</th><th>Interactions</th></tr></thead>
                  <tbody>
                    {list.slice(0, 300).map((c) => { const it = cfg.ct.find((x) => x.value === c.status); return (
                      <tr key={c.id} className={`cursor-pointer ${c.nIx ? "" : ""}`} onClick={() => openContact(c.id)}>
                        <td className="whitespace-nowrap font-medium text-[var(--navy)]"><button type="button" className={`star mr-1 ${c.isKeyPeople ? "on" : ""}`} title="Key people" aria-label="Key people" aria-pressed={c.isKeyPeople} onClick={(e) => { e.stopPropagation(); star(c); }}>★</button>{c.name}{c.nNotes > 0 && <span className="ml-1.5 rounded-full border border-[var(--navy)] px-1.5 text-[10px] font-semibold text-[var(--navy)]" title={`${c.nNotes} note${c.nNotes > 1 ? "s" : ""} Notion`}>N {c.nNotes}</span>}</td>
                        <td className="muted">{c.title}</td>
                        <td>{c.jobCategory ? jcLabel(c.jobCategory) : ""}</td>
                        <td onClick={(e) => e.stopPropagation()}><select className={`ps ${it?.color ?? "s-grey"}`} style={{ minWidth: 150 }} aria-label="Statut" value={c.status} onChange={(e) => setStatus(c, e.target.value)}>{(it ? cfg.ct : [{ value: c.status, label: c.status }, ...cfg.ct]).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></td>
                        <td className="muted whitespace-nowrap">{c.last ? relDate(c.last) : ""}</td>
                        <td className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}><span className="inline-flex items-center gap-1.5"><CallListButton contactId={c.id} on={c.onCallList} bad={c.badPhone} /><Link href={`/contacts/${c.id}#nouvelle`} className="pill pill-ok" title="Interactions">🕓 {c.nIx || "+"}</Link></span></td>
                      </tr>); })}
                    {!list.length && <tr><td colSpan={6} className="muted py-4 text-center">Aucun contact pour ce filtre</td></tr>}
                  </tbody>
                </table>
              </div>
              {list.length > 300 && <div className="muted mt-2 text-xs">300 premiers sur {list.length} : affinez la recherche</div>}
            </>
          ) : <div className="muted py-6 text-center text-sm"><b className="block text-[var(--ink)]">Pas encore de contact</b>Ajoutez le premier interlocuteur de ce compte.</div>}
        </section>
        <div className="flex flex-col gap-4">
          <AccountTimeline accountId={accountId} accountName={accountName} interactions={interactions} notes={notes} contacts={contacts.map((c) => ({ id: c.id, name: c.name }))} users={cfg.users} me={me} types={types} notionToolbar={notionToolbar} />
          {aside}
        </div>
      </div>
    </>
  );
}

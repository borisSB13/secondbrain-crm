"use client";
import PhoneIcon from "@/components/PhoneIcon";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { HuntAccount } from "@/lib/queries/coldcall";
import { toggleCallList } from "@/app/actions/coldcall";
import type { ValueItem } from "@/lib/config";
import { telHref } from "@sbcrm/core";

const NEVER = "Pas adressé";
const MQ = "(max-width: 639px)";
const subscribe = (cb: () => void) => { const m = window.matchMedia(MQ); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); };
/** true sur mobile, false au rendu serveur et avant hydratation (évite un écart d'hydratation). */
const useMobile = () => useSyncExternalStore(subscribe, () => window.matchMedia(MQ).matches, () => false);

/**
 * Chasse : key people à adresser, compte par compte, avec ajout direct à la liste d'appels.
 * Responsive : filtre (compte, nom, poste) et « jamais adressés », comptes repliables (tous ouverts sur grand écran,
 * seul le premier ouvert sur mobile), contacts sur deux lignes avec de vraies cibles tactiles (☎ ajoute à la liste, 📞 appelle).
 */
export default function HuntList({ owner, accounts, ct, acc }: { owner: string; accounts: HuntAccount[]; ct: ValueItem[]; acc: ValueItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(""); const [neverOnly, setNeverOnly] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const mobile = useMobile();
  const color = (list: ValueItem[], v: string) => list.find((x) => x.value === v)?.color ?? "s-grey";
  const label = (list: ValueItem[], v: string) => list.find((x) => x.value === v)?.label ?? v;
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const list = useMemo(() => {
    const s = norm(q.trim());
    return accounts.map((a) => {
      const byName = s && norm(a.name).includes(s);
      const contacts = a.contacts.filter((c) => (!neverOnly || c.st === NEVER) && (!s || byName || norm(`${c.fn} ${c.ln} ${c.ti}`).includes(s)));
      return { ...a, contacts };
    }).filter((a) => a.contacts.length);
  }, [accounts, q, neverOnly]);
  const isOpen = (id: string, k: number) => open[id] ?? (k === 0 || !!q || !mobile);
  const toggleAll = (a: HuntAccount) => start(async () => { for (const c of a.contacts.filter((x) => !x.inList)) await toggleCallList(c.id, owner); router.refresh(); });
  if (!accounts.length) return <div className="p-6 text-center text-sm text-[var(--muted)]">Aucun key people à adresser : tous les key people des comptes sont en RDV, déjà dans la liste ou non intéressés.</div>;
  return (
    <div className="hunt">
      <div className="hunt-tools">
        <input className="input" type="search" placeholder="Compte, nom, poste…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filtrer la chasse" />
        <button type="button" className={`chip ${neverOnly ? "on" : ""}`} aria-pressed={neverOnly} onClick={() => setNeverOnly((v) => !v)}>Jamais adressés</button>
        <span className="muted whitespace-nowrap text-xs">{list.reduce((n, a) => n + a.contacts.length, 0)} contact{list.length > 1 ? "s" : ""} · {list.length} compte{list.length > 1 ? "s" : ""}</span>
      </div>
      {!list.length && <div className="p-6 text-center text-sm text-[var(--muted)]">Aucun contact ne correspond au filtre.</div>}
      {list.map((a, k) => { const todo = a.contacts.filter((c) => !c.inList).length; const on = isOpen(a.id, k); return (
        <section key={a.id} className="hunt-acc">
          <div className="hunt-head">
            <button type="button" className="hunt-toggle" aria-expanded={on} aria-controls={`hunt-${a.id}`} onClick={() => setOpen((o) => ({ ...o, [a.id]: !on }))}><span className={`chev ${on ? "open" : ""}`} aria-hidden="true">▸</span><span className="truncate">{a.name}</span></button>
            <span className={`pill ${color(acc, a.status)}`}>{label(acc, a.status)}</span>
            <span className="muted whitespace-nowrap text-xs">{todo} à adresser{a.contacts.length !== todo ? ` · ${a.contacts.length - todo} dans la liste` : ""}</span>
            <Link className="link hidden text-xs sm:inline" href={`/comptes/${a.id}`}>Fiche compte</Link>
            {todo > 1 && <button type="button" className="btn-sm hunt-all" disabled={pending} onClick={() => toggleAll(a)}><PhoneIcon /> Tout ajouter ({todo})</button>}
          </div>
          {on && <div id={`hunt-${a.id}`} className="hunt-rows">
            {a.contacts.map((c) => (
              <div key={c.id} className={`hunt-row ${c.inList ? "in" : ""}`}>
                <button type="button" className={`telbtn ${c.inList ? "on" : ""}`} disabled={pending} title={c.inList ? "Dans la liste d'appels · cliquer pour retirer" : "Ajouter à la liste d'appels"} aria-pressed={c.inList} aria-label="À appeler" onClick={() => start(async () => { await toggleCallList(c.id, owner); router.refresh(); })}><PhoneIcon /></button>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2"><Link className="truncate font-medium text-[var(--navy)] hover:underline" href={`/comptes/${a.id}?c=${encodeURIComponent(c.id)}`}>{c.fn} {c.ln}</Link><span className={`pill shrink-0 ${color(ct, c.st)}`}>{label(ct, c.st)}</span></span>
                  <span className="muted block truncate text-xs">{c.ti || "Poste non renseigné"}</span>
                </span>
                {c.te ? <a className="hunt-call" href={`tel:${telHref(c.te)}`} title={c.te} aria-label={`Appeler ${c.fn} ${c.ln}`}>📞</a> : <span className="hunt-call off" title="pas de numéro" aria-hidden="true">—</span>}
              </div>
            ))}
          </div>}
        </section>); })}
    </div>
  );
}

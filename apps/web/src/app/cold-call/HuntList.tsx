"use client";
import PhoneIcon from "@/components/PhoneIcon";
import Link from "next/link";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { HuntAccount } from "@/lib/queries/coldcall";
import { toggleCallList } from "@/app/actions/coldcall";
import type { ValueItem } from "@/lib/config";
import { telHref } from "@sbcrm/core";

/** Chasse : key people à adresser, compte par compte, avec ajout direct à la liste d'appels. */
export default function HuntList({ owner, accounts, ct, acc }: { owner: string; accounts: HuntAccount[]; ct: ValueItem[]; acc: ValueItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const color = (list: ValueItem[], v: string) => list.find((x) => x.value === v)?.color ?? "s-grey";
  const label = (list: ValueItem[], v: string) => list.find((x) => x.value === v)?.label ?? v;
  if (!accounts.length) return <div className="p-6 text-center text-sm text-[var(--muted)]">Aucun key people à adresser : tous les key people des comptes sont en RDV, déjà dans la liste ou non intéressés.</div>;
  return (
    <div className="divide-y divide-[var(--line)]">
      {accounts.map((a) => (
        <div key={a.id} className="px-4 py-3">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <Link className="font-semibold text-[var(--navy)] hover:underline" href={`/comptes/${a.id}`}>{a.name}</Link>
            <span className={`pill ${color(acc, a.status)}`}>{label(acc, a.status)}</span>
            <span className="muted text-xs">{a.contacts.filter((c) => !c.inList).length} à adresser</span>
            {a.contacts.filter((c) => !c.inList).length > 1 && <button type="button" className="btn-sm ml-auto" disabled={pending} onClick={() => start(async () => { for (const c of a.contacts.filter((x) => !x.inList)) await toggleCallList(c.id, owner); router.refresh(); })}><PhoneIcon /> Tout ajouter à la liste</button>}
          </div>
          <div className="grid gap-x-6 gap-y-1 md:grid-cols-2">
            {a.contacts.map((c) => (
              <div key={c.id} className="flex min-w-0 items-center gap-2 text-[13px]">
                <button type="button" className={`telbtn shrink-0 ${c.inList ? "on" : ""}`} disabled={pending} title={c.inList ? "Dans la liste d'appels · cliquer pour retirer" : "Ajouter à la liste d'appels"} aria-pressed={c.inList} aria-label="À appeler" onClick={() => start(async () => { await toggleCallList(c.id, owner); router.refresh(); })}><PhoneIcon /></button>
                <span className="min-w-0 flex-1 truncate"><Link className="font-medium hover:underline" href={`/contacts/${c.id}`}>{c.fn} {c.ln}</Link> <span className="muted text-xs">{c.ti}</span></span>
                <span className={`pill ml-auto shrink-0 ${color(ct, c.st)}`}>{label(ct, c.st)}</span>
                {c.te ? <a className="shrink-0 text-xs text-[var(--navy)]" href={`tel:${telHref(c.te)}`} title={c.te}>☎</a> : <span className="shrink-0 text-xs text-[var(--muted)]" title="pas de numéro">—</span>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

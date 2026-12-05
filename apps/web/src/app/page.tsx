import Link from "next/link";
import { getDb } from "@/lib/db";
import { getMe } from "@/lib/me";
import { ownerName, fmtDate, todayISO } from "@/lib/format";

export default async function Dashboard() {
  const db = getDb(); const me = await getMe();
  const weekAgo = new Date(Date.now() - 6 * 86_400_000);
  const [accounts, contacts, interactions, myCallsWeek, myRdvWeek, lateCallbacks, recent] = await Promise.all([
    db.account.count({ where: { deletedAt: null } }),
    db.contact.count({ where: { deletedAt: null } }),
    db.interaction.count({ where: { deletedAt: null } }),
    db.interaction.count({ where: { deletedAt: null, type: "Call", authorCode: me, date: { gte: weekAgo } } }),
    db.interaction.count({ where: { deletedAt: null, type: "Call", authorCode: me, date: { gte: weekAgo }, callOutcome: "rdv" } }),
    db.callListEntry.count({ where: { ownerCode: me, callbackDate: { lt: new Date(todayISO()) } } }),
    db.interaction.findMany({ where: { deletedAt: null }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 12, include: { account: { select: { id: true, name: true } }, participants: { include: { contact: { select: { id: true, firstName: true, lastName: true } } } } } }),
  ]);
  const kpi = (label: string, value: number | string, href?: string) => (
    <div className="card"><div className="text-xs text-zinc-500">{label}</div><div className="mt-1 text-2xl font-semibold">{href ? <Link className="link" href={href}>{value}</Link> : value}</div></div>
  );
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Bonjour {ownerName(me)}</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {kpi("Comptes", accounts, "/comptes")}{kpi("Contacts", contacts, "/contacts")}{kpi("Interactions", interactions)}
        {kpi("Mes appels (7 j)", myCallsWeek)}{kpi("RDV obtenus (7 j)", myRdvWeek)}{kpi("Rappels en retard", lateCallbacks, "/cold-call")}
      </div>
      <section className="card">
        <h2 className="mb-2 font-semibold">Dernières interactions</h2>
        <ul className="divide-y divide-zinc-100">
          {recent.map((i) => (
            <li key={i.id} className="flex flex-wrap items-baseline gap-2 py-1.5 text-sm">
              <span className="w-20 text-zinc-500">{fmtDate(i.date)}</span>
              <span className="rounded bg-zinc-100 px-1.5 text-xs">{i.type}</span>
              <span>{i.participants.map((p, k) => <span key={p.contactId}>{k > 0 && ", "}<Link className="link" href={`/contacts/${p.contactId}`}>{p.contact.firstName} {p.contact.lastName}</Link></span>)}</span>
              <Link className="muted hover:underline" href={`/comptes/${i.account.id}`}>{i.account.name}</Link>
              <span className="truncate text-zinc-600">{i.text.slice(0, 90)}</span>
              <span className="ml-auto text-xs text-zinc-400">{ownerName(i.authorCode)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

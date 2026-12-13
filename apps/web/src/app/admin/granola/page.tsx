import { getDb } from "@/lib/db";
import { getMe } from "@/lib/me";
import { ownerName } from "@/lib/format";
import GranolaPanel from "./GranolaPanel";

export const dynamic = "force-dynamic";

/** Admin › Granola : état du connecteur, réunions à rattacher, dernières notes créées. */
export default async function GranolaPage() {
  const me = await getMe(); const db = getDb();
  const [u, users, pend, done, setting] = await Promise.all([
    db.user.findUnique({ where: { code: me }, select: { granolaApiKeyEnc: true } }),
    db.user.findMany({ select: { code: true, name: true, granolaApiKeyEnc: true } }),
    db.granolaMeeting.findMany({ where: { status: { in: ["pending", "proposed"] } }, orderBy: { date: "desc" }, include: { account: { select: { name: true } } } }),
    db.granolaMeeting.findMany({ where: { status: "done" }, orderBy: { processedAt: "desc" }, take: 15, include: { account: { select: { id: true, name: true } } } }),
    db.appSetting.findUnique({ where: { key: "granola" } }),
  ]);
  const last = ((setting?.value as { last?: Record<string, string> } | null)?.last ?? {})[me] ?? "";
  const cids = [...new Set(done.flatMap((d) => d.contactIds))];
  const cts = cids.length ? await db.contact.findMany({ where: { id: { in: cids } }, select: { id: true, firstName: true, lastName: true } }) : [];
  const nameOf = new Map(cts.map((c) => [c.id, `${c.firstName} ${c.lastName}`.trim()]));
  const candNames = await db.account.findMany({ where: { id: { in: [...new Set(pend.flatMap((p) => p.candidateAccountIds))] } }, select: { id: true, name: true } });
  const cand = new Map(candNames.map((a) => [a.id, a.name]));
  return <GranolaPanel me={me} meName={ownerName(me)} connected={!!u?.granolaApiKeyEnc} others={users.filter((x) => x.code !== me).map((x) => ({ name: x.name || ownerName(x.code), connected: !!x.granolaApiKeyEnc }))} last={last} doneTotal={await db.granolaMeeting.count({ where: { status: "done" } })}
    webhook={Boolean((process.env.GRANOLA_WEBHOOK_SECRET ?? "").trim()) && !["none", "-"].includes((process.env.GRANOLA_WEBHOOK_SECRET ?? "").trim())}
    pending={pend.map((p) => { const x = p.extra as { proposeIx?: string; proposeTitle?: string; proposeType?: string }; return { id: p.id, status: p.status, date: p.date?.toISOString().slice(0, 10) ?? "", title: p.title, emails: p.externalEmails, by: ownerName(p.ownerCode), why: p.reason, accountId: p.accountId ?? p.candidateAccountIds[0] ?? null, accountName: p.account?.name ?? (p.candidateAccountIds[0] ? cand.get(p.candidateAccountIds[0]) ?? "" : ""), ixTitle: x.proposeTitle ?? x.proposeType ?? "" }; })}
    done={done.map((d) => ({ id: d.id, date: d.date?.toISOString().slice(0, 10) ?? "", title: d.title, accountId: d.account?.id ?? "", accountName: d.account?.name ?? "", contacts: d.contactIds.map((c) => nameOf.get(c) ?? "").filter(Boolean).join(", "), notionUrl: d.notionUrl }))} />;
}

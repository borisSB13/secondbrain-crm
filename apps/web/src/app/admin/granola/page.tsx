import { getDb } from "@/lib/db";
import { getMe } from "@/lib/me";
import { ownerName } from "@/lib/format";
import { notionReadAvailable } from "@/lib/notion/pages";
import GranolaPanel from "./GranolaPanel";

export const dynamic = "force-dynamic";

/** Admin › Granola : état du connecteur, réunions à rattacher, dernières notes créées (spec §7). */
export default async function GranolaPage() {
  const me = await getMe(); const db = getDb();
  const [u, users, pend, done, setting, doneTotal] = await Promise.all([
    db.user.findUnique({ where: { code: me }, select: { granolaApiKeyEnc: true } }),
    db.user.findMany({ select: { code: true, name: true, granolaApiKeyEnc: true } }),
    db.granolaMeeting.findMany({ where: { status: { in: ["pending", "proposed", "new", "creating"] } }, orderBy: { date: "desc" }, include: { account: { select: { name: true } } } }),
    db.granolaMeeting.findMany({ where: { status: "done" }, orderBy: { processedAt: "desc" }, take: 15, include: { account: { select: { id: true, name: true } } } }),
    db.appSetting.findUnique({ where: { key: "granola" } }),
    db.granolaMeeting.count({ where: { status: "done" } }),
  ]);
  const last = ((setting?.value as { last?: Record<string, string> } | null)?.last ?? {})[me] ?? "";
  const cids = [...new Set(done.flatMap((d) => d.contactIds))];
  const cts = cids.length ? await db.contact.findMany({ where: { id: { in: cids } }, select: { id: true, firstName: true, lastName: true } }) : [];
  const nameOf = new Map(cts.map((c) => [c.id, `${c.firstName} ${c.lastName}`.trim()]));
  const candNames = await db.account.findMany({ where: { id: { in: [...new Set(pend.flatMap((p) => p.candidateAccountIds))] } }, select: { id: true, name: true } });
  const cand = new Map(candNames.map((a) => [a.id, a.name]));
  const secret = (process.env.GRANOLA_WEBHOOK_SECRET ?? "").trim();
  return <GranolaPanel me={me} meName={ownerName(me)} connected={!!u?.granolaApiKeyEnc} others={users.filter((x) => x.code !== me).map((x) => ({ name: x.name || ownerName(x.code), connected: !!x.granolaApiKeyEnc }))} last={last} doneTotal={doneTotal}
    webhook={Boolean(secret) && !["none", "-"].includes(secret)} notion={notionReadAvailable()}
    pending={pend.map((p) => ({ id: p.id, date: p.date?.toISOString().slice(0, 10) ?? "", title: p.title, emails: p.externalEmails, by: ownerName(p.ownerCode), why: p.reason || (p.status === "creating" ? "Création en cours…" : ""), accountId: p.accountId ?? p.candidateAccountIds[0] ?? null, accountName: p.account?.name ?? (p.candidateAccountIds[0] ? cand.get(p.candidateAccountIds[0]) ?? "" : "") }))}
    done={done.map((d) => ({ id: d.id, date: d.date?.toISOString().slice(0, 10) ?? "", title: d.title, accountId: d.account?.id ?? "", accountName: d.account?.name ?? "", contacts: d.contactIds.map((c) => nameOf.get(c) ?? "").filter(Boolean).join(", "), notionUrl: d.notionUrl, db: String((d.extra as { db?: string })?.db ?? "") }))} />;
}

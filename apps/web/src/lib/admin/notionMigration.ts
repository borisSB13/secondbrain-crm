import "server-only";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { Prisma } from "@sbcrm/db";
import { notionPageKey, isHtmlNote, mdToHtml, htmlPlain, htmlEscape } from "@sbcrm/core";
import { notionGetSlow, pageIdOf, titleOf, fetchBlockTree } from "@/lib/notion/pages";
import { blocksToHtml, dateInTitle, pageDateProperty } from "@/lib/notion/html";
import { matchNotionNote } from "@/lib/notionMatch";

/**
 * Migration des notes Notion vers des notes de RDV natives.
 * 1. extraction : pour chaque note du cache Notion des comptes (et chaque lien notion_note_links), lecture de la page
 *    (titre, propriété date, blocs → HTML), rapprochement automatique, ligne `notion_migrations` en attente ;
 * 2. validation dans Admin › Notes Notion : la personne corrige date / compte / participants / action puis valide ;
 * 3. application : création d'une note de RDV (source « notion »), fusion dans le RDV du même jour, ou mise à jour.
 * L'extraction tourne en tâche de fond (after()), par lots, reprenable : les pages déjà en table sont sautées.
 */
export type MigState = { running: boolean; by: string; at: string; done: number; total: number; errors: number; lastError: string; startedAt: string; finishedAt: string };
const KEY = "notionmig";
const EMPTY: MigState = { running: false, by: "", at: "", done: 0, total: 0, errors: 0, lastError: "", startedAt: "", finishedAt: "" };
const STALE_MS = 3 * 60 * 1000;

export async function migState(): Promise<MigState> {
  const s = await getDb().appSetting.findUnique({ where: { key: KEY } });
  const v = { ...EMPTY, ...((s?.value as Partial<MigState> | null) ?? {}) };
  if (v.running && v.at && Date.now() - new Date(v.at).getTime() > STALE_MS) v.running = false; // tâche interrompue (redémarrage)
  return v;
}
async function saveState(v: MigState): Promise<void> {
  await getDb().appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value: v }, update: { value: v } });
}

type Candidate = { pageKey: string; accountId: string; url: string; cacheDate: string; cacheTitle: string };
type Cache = { n?: { d?: string; t?: string; u?: string }[] } | null;

/** Notes à extraire : cache Notion des comptes + liens contacts, moins les pages déjà en table. */
export async function candidates(): Promise<Candidate[]> {
  const db = getDb();
  const [accounts, links, have] = await Promise.all([
    db.account.findMany({ where: { deletedAt: null, notionNotesCache: { not: Prisma.DbNull } }, select: { id: true, notionNotesCache: true } }),
    db.notionNoteLink.findMany({ select: { accountId: true, pageKey: true } }),
    db.notionMigration.findMany({ select: { id: true } }),
  ]);
  const done = new Set(have.map((h) => h.id));
  const out = new Map<string, Candidate>();
  for (const a of accounts) for (const n of (a.notionNotesCache as Cache)?.n ?? []) {
    const k = notionPageKey(n.u ?? ""); if (!k || done.has(k) || out.has(k)) continue;
    out.set(k, { pageKey: k, accountId: a.id, url: n.u ?? "", cacheDate: /^\d{4}-\d{2}-\d{2}$/.test(n.d ?? "") ? n.d! : "", cacheTitle: (n.t ?? "").split("\n")[0].trim() });
  }
  const live = new Set(accounts.map((a) => a.id));
  for (const l of links) if (!done.has(l.pageKey) && !out.has(l.pageKey) && live.has(l.accountId)) out.set(l.pageKey, { pageKey: l.pageKey, accountId: l.accountId, url: `https://www.notion.so/${l.pageKey.slice(1)}`, cacheDate: "", cacheTitle: "" });
  return [...out.values()];
}

/** Lit une page Notion et enregistre la ligne de migration (rapprochement automatique). Les erreurs de lecture gardent la ligne avec `error`. */
export async function extractOne(c: Candidate): Promise<"ok" | "error"> {
  const db = getDb();
  let title = c.cacheTitle, propertyDate = "", createdDate = "", bodyHtml = "", error = "";
  try {
    const id = pageIdOf(c.url || c.pageKey.slice(1));
    const page = await notionGetSlow(`/pages/${id}`);
    title = titleOf(page) || title;
    propertyDate = pageDateProperty(page);
    createdDate = String(page.created_time ?? "").slice(0, 10);
    bodyHtml = blocksToHtml(await fetchBlockTree(id)).slice(0, 60000);
  } catch (e) { error = (e as Error).message.slice(0, 300); }
  const bodyText = htmlPlain(bodyHtml, 20000);
  const [contacts, links, interactions] = await Promise.all([
    db.contact.findMany({ where: { accountId: c.accountId, deletedAt: null }, select: { id: true, firstName: true, lastName: true, email: true } }),
    db.notionNoteLink.findMany({ where: { pageKey: c.pageKey }, select: { contactIds: true } }),
    db.interaction.findMany({ where: { accountId: c.accountId, deletedAt: null }, select: { id: true, date: true, type: true, notionUrl: true, title: true, text: true } }),
  ]);
  const m = matchNotionNote({
    pageKey: c.pageKey, title, bodyText, cacheDate: c.cacheDate, propertyDate, titleDate: dateInTitle(title), createdDate,
    linkedContactIds: [...new Set(links.flatMap((l) => l.contactIds))].filter((id) => contacts.some((x) => x.id === id)),
    contacts, interactions: interactions.map((x) => ({ id: x.id, date: x.date.toISOString().slice(0, 10), type: x.type, notionKey: notionPageKey(x.notionUrl), title: x.title, text: x.text })),
  });
  const data = { accountId: c.accountId, url: c.url, title: title.slice(0, 300), date: m.date ? new Date(m.date) : null, dateSource: m.dateSource, bodyHtml, bodyText: bodyText.slice(0, 20000), contactIds: m.contactIds, action: m.action, targetIxId: m.targetIxId, targetTitle: m.targetTitle.slice(0, 300), confidence: error ? "low" : m.confidence, error };
  await db.notionMigration.upsert({ where: { id: c.pageKey }, create: { id: c.pageKey, ...data }, update: { ...data, status: "pending", interactionId: null, appliedAt: null } });
  return error ? "error" : "ok";
}

/** Extraction complète en tâche de fond : lots de 20, état dans app_settings (progression, erreurs), reprenable. */
export async function runExtraction(me: string): Promise<void> {
  const list = await candidates();
  let st: MigState = { ...EMPTY, running: true, by: me, at: new Date().toISOString(), total: list.length, startedAt: new Date().toISOString() };
  await saveState(st);
  try {
    for (let i = 0; i < list.length; i += 20) {
      for (const c of list.slice(i, i + 20)) {
        const r = await extractOne(c).catch((e: Error) => { st.lastError = e.message.slice(0, 300); return "error" as const; });
        st.done++; if (r === "error") st.errors++;
      }
      st = { ...st, at: new Date().toISOString() };
      const cur = await migState(); if (!cur.running && cur.by === "stop") { st.lastError = "Arrêt demandé"; break; }
      await saveState(st);
    }
  } catch (e) { st.lastError = (e as Error).message.slice(0, 300); }
  await saveState({ ...st, running: false, at: new Date().toISOString(), finishedAt: new Date().toISOString() });
}
export async function requestStop(): Promise<void> { const s = await migState(); await saveState({ ...s, running: false, by: "stop" }); }

export type ApplyInput = { date?: string; accountId?: string; title?: string; contactIds?: string[]; action?: "create" | "merge" | "update" | "ignore"; targetIxId?: string | null };
const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Applique une ligne validée : crée / fusionne / met à jour la note, marque la ligne « done ». Idempotent (ligne déjà traitée → rien). */
export async function applyMigration(me: string, id: string, o: ApplyInput = {}): Promise<{ interactionId: string | null }> {
  const db = getDb();
  const m = await db.notionMigration.findUnique({ where: { id } });
  if (!m) throw new Error("Ligne introuvable");
  if (m.status === "done") return { interactionId: m.interactionId };
  const action = o.action ?? (m.action as ApplyInput["action"]) ?? "create";
  if (action === "ignore") { await db.notionMigration.update({ where: { id }, data: { status: "ignored", action: "ignore" } }); return { interactionId: null }; }
  const accountId = o.accountId ?? m.accountId;
  const acc = await db.account.findFirst({ where: { id: accountId, deletedAt: null }, select: { id: true, ownerCode: true } });
  if (!acc) throw new Error("Compte introuvable");
  const dateIso = o.date ?? (m.date ? m.date.toISOString().slice(0, 10) : "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) throw new Error("Indique la date de la note");
  const title = (o.title ?? m.title).trim().slice(0, 300) || "Note Notion";
  const wanted = o.contactIds ?? m.contactIds;
  const contactIds = wanted.length ? (await db.contact.findMany({ where: { id: { in: wanted }, accountId, deletedAt: null }, select: { id: true } })).map((c) => c.id) : [];
  const body = m.bodyHtml || `<p><a href="${htmlEscape(m.url)}" target="_blank" rel="noopener noreferrer">Ouvrir la note dans Notion ↗</a></p>`;
  const extra = { notionMigration: { pageKey: id, at: new Date().toISOString(), by: me } };
  let ixId: string;
  await db.$transaction(async (tx) => {
    if (action === "create") {
      ixId = uid("x-");
      const ix = await tx.interaction.create({ data: { id: ixId, accountId, date: new Date(dateIso), type: "RDV", text: title, title, body, authorCode: acc.ownerCode || me, source: "notion", notionUrl: m.url, extra, participants: { create: contactIds.map((contactId, i) => ({ contactId, isPrimary: i === 0 })) } } });
      await audit(tx, { userCode: me, entity: "interaction", entityId: ixId, action: "create", after: ix });
    } else {
      const targetId = o.targetIxId ?? m.targetIxId;
      const ix = targetId ? await tx.interaction.findFirst({ where: { id: targetId, accountId, deletedAt: null }, include: { participants: { select: { contactId: true } } } }) : null;
      if (!ix) throw new Error("La note cible n'existe plus sur ce compte : choisis « Créer une note de RDV ».");
      ixId = ix.id;
      const cur = ix.body ?? "";
      const curHtml = isHtmlNote(cur) ? cur : mdToHtml(cur);
      const already = (ix.extra as { notionMigration?: { pageKey?: string } } | null)?.notionMigration?.pageKey === id;
      const newBody = already ? curHtml : action === "update" && !curHtml.trim() ? body : `${curHtml}<h3>Note Notion${title !== ix.title ? " · " + htmlEscape(title) : ""}</h3>${body}`;
      const have = new Set(ix.participants.map((p) => p.contactId));
      const add = contactIds.filter((c) => !have.has(c));
      await tx.interaction.update({ where: { id: ix.id }, data: { body: newBody.slice(0, 60000), title: ix.title || title, notionUrl: ix.notionUrl || m.url, editedAt: new Date(), version: { increment: 1 }, extra: { ...((ix.extra as object) ?? {}), ...extra }, participants: add.length ? { create: add.map((contactId) => ({ contactId, isPrimary: !have.size && contactId === add[0] })) } : undefined } });
      await audit(tx, { userCode: me, entity: "interaction", entityId: ix.id, action: "notion-" + action, before: { body: cur }, after: { notionUrl: m.url } });
    }
    await tx.notionMigration.update({ where: { id }, data: { status: "done", action, accountId, date: new Date(dateIso), title, contactIds, targetIxId: action === "create" ? null : (o.targetIxId ?? m.targetIxId), interactionId: ixId, appliedAt: new Date(), error: "" } });
  });
  return { interactionId: ixId! };
}

/** Valide d'un coup les lignes sûres (confiance élevée) sans correction, par lots. Renvoie le nombre traité et le reste. */
export async function applySafe(me: string, limit = 100): Promise<{ done: number; failed: number; left: number }> {
  const db = getDb();
  const rows = await db.notionMigration.findMany({ where: { status: "pending", confidence: "high", error: "" }, orderBy: { date: "asc" }, take: limit, select: { id: true } });
  let done = 0, failed = 0;
  for (const r of rows) { try { await applyMigration(me, r.id); done++; } catch (e) { failed++; await db.notionMigration.update({ where: { id: r.id }, data: { error: (e as Error).message.slice(0, 300), confidence: "medium" } }); } }
  const left = await db.notionMigration.count({ where: { status: "pending", confidence: "high", error: "" } });
  return { done, failed, left };
}

export async function migrationCounts() {
  const db = getDb();
  const g = await db.notionMigration.groupBy({ by: ["status"], _count: { _all: true } });
  const n = (s: string) => g.find((x) => x.status === s)?._count._all ?? 0;
  return { pending: n("pending"), done: n("done"), ignored: n("ignored"), high: await db.notionMigration.count({ where: { status: "pending", confidence: "high", error: "" } }) };
}

import "server-only";
import { getDb } from "@/lib/db";
import { audit } from "@/lib/audit";
import { ownerName } from "@/lib/format";
import { createAccountNote, notionInventory } from "./notes";

const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const liUrl = (u: string): string => { const s = (u || "").trim(); if (!s || !/linkedin\.com/i.test(s)) return ""; return /^https?:\/\//i.test(s) ? s : "https://" + s.replace(/^\/+/, ""); };
const mdEsc = (t: string) => t.replace(/([[\]])/g, "\\$1");

export type ManualNoteInput = { contactIds: string[]; title: string; date: string; type: "Call" | "RDV" | "Prep"; log: boolean; status: string; brief: string };
/**
 * §9 : « Préparer un call ou un RDV » → note Notion dans la base de notes du compte (repli : sous-page de la page du
 * compte s'il n'y a vraiment aucune base), lien note → contacts, interaction Call / RDV si « journaliser » (pas pour Prep),
 * statut des contacts (choisi, sinon « Pas adressé » → « Contacté », pas pour Prep).
 */
export async function createManualNote(me: string, inp: ManualNoteInput): Promise<{ url: string; interactionId: string | null; dbTitle: string }> {
  const db = getDb();
  const cts = await db.contact.findMany({ where: { id: { in: inp.contactIds }, deletedAt: null }, select: { id: true, firstName: true, lastName: true, title: true, linkedinUrl: true, status: true, accountId: true, account: { select: { id: true, name: true } } } });
  if (!cts.length) throw new Error("Contact introuvable");
  const a = cts[0].account; const same = cts.filter((c) => c.accountId === a.id);
  const ppl = same.map((c) => { const u = liUrl(c.linkedinUrl), nm = mdEsc(`${c.firstName} ${c.lastName}`.trim()); return `- ${u ? `[${nm}](${u})` : nm}${c.title ? " — " + mdEsc(c.title) : ""} (${mdEsc(a.name)})`; });
  const markdown = `## Participants\n${ppl.join("\n")}\n- ${ownerName(me)} (SecondBrain)\n\n## Contexte\n${inp.brief.trim() ? inp.brief.trim() + "\n" : ""}\n## Next steps\n- [ ] \n`;
  const note = await createAccountNote({ accountId: a.id, accountName: a.name, title: inp.title, date: inp.date, markdown, allowPageFallback: true });
  const contactIds = same.map((c) => c.id); let interactionId: string | null = null;
  await db.$transaction(async (tx) => {
    await tx.notionNoteLink.upsert({ where: { accountId_pageKey: { accountId: a.id, pageKey: note.pageKey } }, create: { accountId: a.id, pageKey: note.pageKey, contactIds }, update: { contactIds } });
    if (inp.log && inp.type !== "Prep") {
      interactionId = uid("x-");
      const ix = await tx.interaction.create({ data: { id: interactionId, accountId: a.id, date: new Date(inp.date), type: inp.type === "Call" ? "Call" : "RDV", text: inp.title.slice(0, 300), title: inp.title.slice(0, 300), notionUrl: note.url, authorCode: me, approved: false, source: "manual", participants: { create: contactIds.map((contactId, i) => ({ contactId, isPrimary: i === 0 })) } } });
      await audit(tx, { userCode: me, entity: "interaction", entityId: interactionId, action: "create", after: ix });
    }
    for (const c of same) {
      const st = inp.status && inp.status !== c.status ? inp.status : !inp.status && c.status === "Pas adressé" && inp.type !== "Prep" ? "Contacté" : "";
      if (st) { await tx.contact.update({ where: { id: c.id }, data: { status: st } }); await audit(tx, { userCode: me, entity: "contact", entityId: c.id, action: "update", before: { status: c.status }, after: { status: st } }); }
    }
  });
  await notionInventory(a.id, true).catch(() => {});
  return { url: note.url, interactionId, dbTitle: note.dbTitle };
}

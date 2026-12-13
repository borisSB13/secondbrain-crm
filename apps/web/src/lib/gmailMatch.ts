
/** Message Gmail réduit à ses en-têtes (jamais le corps). */
export type GmailMsg = { id: string; date: number; from: string; to: string; cc: string; subject: string; labels: string[] };
export type GmailThread = { id: string; messages: GmailMsg[] };
/** Entrée de gmail_meta : {by, dir, dt, n, s} (s = sujet, ajouté par le scan ; absent sur l'import de l'ancienne app). */
export type GmailEntry = { by: string; dir: "in" | "out"; dt: string; n: number; s?: string };

const ADDR = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
export function addresses(header: string): string[] {
  return [...new Set((header.match(ADDR) ?? []).map((a) => a.toLowerCase()))];
}
/** AAAA-MM-JJ en heure de Paris (un mail envoyé à 23 h reste sur le bon jour). */
export function parisDay(ms: number): string {
  return new Date(ms).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
}
export function cleanSubject(s: string): string {
  return s.replace(/^((re|fwd?|tr|fw)\s*:\s*)+/i, "").trim().slice(0, 120);
}

/**
 * Rapproche les fils d'une boîte des contacts du CRM (adresse exacte, insensible à la casse) et calcule par contact
 * et par fil : nb de messages où il figure, date du dernier, sens du dernier (envoyé par moi / reçu), sujet.
 * Les messages spam / corbeille / brouillon sont ignorés, ainsi que les adresses internes.
 */
export function matchThreads(threads: GmailThread[], meEmail: string, contactByEmail: Map<string, string>, by: string): Map<string, Record<string, GmailEntry>> {
  const out = new Map<string, Record<string, GmailEntry>>();
  const me = meEmail.toLowerCase();
  for (const t of threads) {
    const msgs = t.messages.filter((m) => !m.labels.some((l) => l === "SPAM" || l === "TRASH" || l === "DRAFT")).sort((a, b) => a.date - b.date);
    if (!msgs.length) continue;
    const subject = cleanSubject(msgs[0].subject);
    const per = new Map<string, { n: number; last: GmailMsg }>();
    for (const m of msgs) {
      const ids = new Set<string>();
      for (const a of [...addresses(m.from), ...addresses(m.to), ...addresses(m.cc)]) { const cid = contactByEmail.get(a); if (cid) ids.add(cid); }
      for (const cid of ids) { const p = per.get(cid); if (p) { p.n++; p.last = m; } else per.set(cid, { n: 1, last: m }); }
    }
    for (const [cid, p] of per) {
      const dir: "in" | "out" = addresses(p.last.from).includes(me) ? "out" : "in";
      const rec = out.get(cid) ?? {}; rec[t.id] = { by, dir, dt: parisDay(p.last.date), n: p.n, s: subject }; out.set(cid, rec);
    }
  }
  return out;
}

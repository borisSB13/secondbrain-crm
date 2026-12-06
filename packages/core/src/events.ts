/** Règles métier des évènements (salons), reprises de crm.html. */

export const EVENT_OUTCOMES = { rdv: "RDV pris", int: "Intéressé", chat: "Simple échange", no: "Pas intéressé" } as const;
export type EventOutcome = keyof typeof EVENT_OUTCOMES;
export const EVENT_OUTCOME_ORDER: EventOutcome[] = ["rdv", "int", "chat", "no"];
/** Rang pour « meilleur résultat » d'une société. */
export const EVENT_OUTCOME_RANK: Record<EventOutcome, number> = { rdv: 0, int: 1, chat: 2, no: 3 };

/** Rencontre enregistrée sur un salon (contact_events.met). */
export interface Met { at?: number; by?: string; nt?: string; oc?: string; ix?: string; ed?: number; edBy?: string }
/** Suivi après salon (contact_events.followup). */
export interface Followup { at?: number; by?: string; done?: boolean; doneAt?: number; doneBy?: string; rdv?: { at: number; by?: string } | null }

export const metOutcome = (m: Met | null | undefined): EventOutcome => (m?.oc && m.oc in EVENT_OUTCOMES ? (m.oc as EventOutcome) : "chat");

/** Statut du contact après une rencontre (evSave de crm.html). */
export function statusAfterEncounter(current: string, oc: EventOutcome, rank: Record<string, number>): string | null {
  const rk = rank[current] ?? 2;
  if (oc === "rdv" && current !== "RDV confirmé") return "RDV confirmé";
  if (oc === "int" && rk < 5) return "Ok pour RDV";
  if (oc === "no") return "Not interested";
  if (current === "Pas adressé") return "Contacté";
  return null;
}

/** Texte de l'interaction « Événement » liée à une rencontre. */
export function encounterText(eventLabel: string, oc: EventOutcome, note: string): string {
  return `${eventLabel} · ${EVENT_OUTCOMES[oc]}${note.trim() ? " · " + note.trim() : ""}`;
}

/** Fenêtre d'affichage des photos : 7 jours avant le début → 3 jours après la fin (en millisecondes). */
export function photoWindow(dateFrom: string | null, dateTo: string | null): { from: number; to: number } | null {
  if (!dateFrom) return null;
  const s = new Date(dateFrom + "T00:00:00Z"); s.setUTCDate(s.getUTCDate() - 7);
  const f = new Date((dateTo || dateFrom) + "T00:00:00Z"); f.setUTCDate(f.getUTCDate() + 4);
  return { from: s.getTime(), to: f.getTime() - 1 };
}
/** Date d'expiration d'une photo : fin de fenêtre, sinon 14 jours après l'ajout. */
export function photoExpiry(win: { from: number; to: number } | null, addedAt: number): number {
  return win ? win.to : addedAt + 14 * 864e5;
}

/** Évènement courant par défaut : le prochain daté (≥ J-7), sinon le plus inscrit. */
export function defaultEventId(events: { id: string; dateFrom: string | null }[], registrations: Record<string, number>, today: string): string {
  const d = new Date(today + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 7); const min = d.toISOString().slice(0, 10);
  const dated = events.filter((e) => e.dateFrom && e.dateFrom >= min).sort((a, b) => a.dateFrom!.localeCompare(b.dateFrom!));
  if (dated[0]) return dated[0].id;
  return events.slice().sort((a, b) => (registrations[b.id] ?? 0) - (registrations[a.id] ?? 0))[0]?.id ?? "";
}

/** Répartition 50/50 des profils entre Boris et Paul, par compte (un compte entier va au même utilisateur ; evSplit de crm.html). */
export function splitFiftyFifty(items: { contactId: string; accountId: string; ownerCode: string }[]): { BL: string[]; PM: string[] } {
  const by = new Map<string, { a: string; ids: string[]; o: "BL" | "PM" }>();
  for (const it of items) { const g = by.get(it.accountId) ?? { a: it.accountId, ids: [], o: it.ownerCode === "PM" ? "PM" : "BL" }; g.ids.push(it.contactId); by.set(it.accountId, g); }
  const side: Record<"BL" | "PM", { a: string; ids: string[] }[]> = { BL: [], PM: [] };
  for (const g of by.values()) side[g.o].push(g);
  const n = (s: "BL" | "PM") => side[s].reduce((t, x) => t + x.ids.length, 0);
  for (let guard = 0; guard < 500; guard++) {
    const big: "BL" | "PM" = n("BL") > n("PM") ? "BL" : "PM", small: "BL" | "PM" = big === "BL" ? "PM" : "BL", diff = n(big) - n(small);
    if (diff <= 1) break;
    const cand = side[big].filter((x) => x.ids.length * 2 <= diff + 1).sort((x, y) => y.ids.length - x.ids.length)[0];
    if (!cand) break;
    side[big] = side[big].filter((x) => x !== cand); side[small].push(cand);
  }
  return { BL: side.BL.flatMap((x) => x.ids), PM: side.PM.flatMap((x) => x.ids) };
}

/** « Déjà rencontré en RDV » : RDV loggués, notes Notion, statut RDV confirmé (evMetInfo de crm.html). */
export function metInfo(p: { rdvDates: { date: string; by: string }[]; notionNotes: number; status: string; accountOwner: string }): { why: string[]; who: string[]; rdvDate: string } | null {
  const rdv = p.rdvDates.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
  const who = new Set(p.rdvDates.map((r) => r.by).filter((b) => b === "BL" || b === "PM"));
  const why: string[] = [];
  if (rdv) why.push(`RDV le ${rdv.date.split("-").reverse().join("/")}`);
  if (p.notionNotes) why.push(`${p.notionNotes} note${p.notionNotes > 1 ? "s" : ""} Notion`);
  if (p.status === "RDV confirmé" && !rdv) why.push("statut RDV confirmé");
  if (!why.length) return null;
  if (!who.size && (p.accountOwner === "BL" || p.accountOwner === "PM")) who.add(p.accountOwner);
  return { why, who: (["BL", "PM"] as const).filter((o) => who.has(o)), rdvDate: rdv?.date ?? "" };
}

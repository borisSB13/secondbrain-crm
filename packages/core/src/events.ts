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

/** Évènement courant par défaut : le prochain daté (≥ J-7), sinon le plus inscrit. */
export function defaultEventId(events: { id: string; dateFrom: string | null }[], registrations: Record<string, number>, today: string): string {
  const d = new Date(today + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 7); const min = d.toISOString().slice(0, 10);
  const dated = events.filter((e) => e.dateFrom && e.dateFrom >= min).sort((a, b) => a.dateFrom!.localeCompare(b.dateFrom!));
  if (dated[0]) return dated[0].id;
  return events.slice().sort((a, b) => (registrations[b.id] ?? 0) - (registrations[a.id] ?? 0))[0]?.id ?? "";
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

import type { EvAccount, EvPerson } from "./queries/events";
import { metOutcome, type Met, type Followup, type EventOutcome } from "@sbcrm/core";

/** Calculs partagés entre les vues Live / Résumé / Duel (evData, evSummary, evDuel de crm.html). Utilisable côté client. */
export const accSeen = (a: EvAccount) => a.people.some((p) => p.met);
export const accSeenBy = (a: EvAccount, o: string) => a.people.some((p) => p.met?.by === o);
export const metDate = (m: Met | null | undefined) => (m?.at ? new Date(m.at).toISOString().slice(0, 10) : "");
export const metTime = (m: Met | null | undefined) => (m?.at ? new Date(m.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "");
export const fuOf = (p: EvPerson): Followup | null => (p.met && p.fu ? p.fu : null);

export type MetEntry = { c: EvPerson; a: EvAccount; m: Met; oc: EventOutcome };
export function metList(accounts: EvAccount[]): MetEntry[] {
  const out: MetEntry[] = [];
  for (const a of accounts) for (const c of a.people) if (c.met) out.push({ c, a, m: c.met, oc: metOutcome(c.met) });
  return out.sort((x, y) => (y.m.at ?? 0) - (x.m.at ?? 0));
}

export function headStats(accounts: EvAccount[]) {
  const seen = accounts.filter(accSeen).length;
  const by = { BL: accounts.filter((a) => accSeenBy(a, "BL")).length, PM: accounts.filter((a) => accSeenBy(a, "PM")).length };
  const kpReg = accounts.reduce((s, a) => s + a.people.filter((p) => p.kp).length, 0);
  const kpMet = accounts.reduce((s, a) => s + a.people.filter((p) => p.kp && p.met).length, 0);
  const regN = accounts.reduce((s, a) => s + a.people.length, 0);
  const metN = accounts.reduce((s, a) => s + a.people.filter((p) => p.met).length, 0);
  return { seen, by, kpReg, kpMet, regN, metN, total: accounts.length };
}

/** RDV obtenus après l'évènement grâce au follow up, par utilisateur. */
export const rdvPostEvent = (met: MetEntry[], o?: string) => met.filter((x) => x.oc !== "rdv" && fuOf(x.c)?.rdv && (!o || (fuOf(x.c)!.rdv!.by || x.m.by) === o)).length;

export const initialsOf = (p: { fn: string; ln: string }) => (((p.fn[0] ?? "") + (p.ln[0] ?? "")).toUpperCase() || "?");

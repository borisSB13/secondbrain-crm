import { describe, it, expect } from "vitest";
import { callOutcomeEffects, dueState, addDays, telHref, statusAfterEncounter, STATUS_RANK, encounterText, defaultEventId, metInfo } from "@sbcrm/core";

const today = "2026-12-06";
const base = { today, contact: { status: "Pas adressé", phone: "+33 6 11 22 33 44", phone2: "", badPhones: [], approachChannel: "" }, current: null };

describe("cold call : résultats d'appel (sessOutcome)", () => {
  it("RDV fixé → statut RDV confirmé, retiré de la liste", () => {
    const e = callOutcomeEffects({ ...base, outcome: "rdv", note: "mardi 10h" });
    expect(e.status).toBe("RDV confirmé"); expect(e.list).toBeNull(); expect(e.approachChannel).toBe("Call"); expect(e.text).toBe("RDV fixé · mardi 10h");
  });
  it("Intéressé → Ok pour RDV, reste dans la liste sans date automatique", () => {
    const e = callOutcomeEffects({ ...base, outcome: "int" });
    expect(e.status).toBe("Ok pour RDV"); expect(e.list).toEqual({ callbackDate: null, note: "" });
    expect(callOutcomeEffects({ ...base, outcome: "int", current: { callbackDate: "2026-12-20", note: "" } }).list?.callbackDate).toBe("2026-12-20");
  });
  it("Messagerie → reste dans la liste sans date, statut Contacté si pas adressé", () => {
    const e = callOutcomeEffects({ ...base, outcome: "nr" });
    expect(e.list).toEqual({ callbackDate: null, note: "" }); expect(e.status).toBe("Contacté");
  });
  it("Discussion garde la date future, efface une date passée", () => {
    expect(callOutcomeEffects({ ...base, outcome: "disc", current: { callbackDate: "2026-12-20", note: "x" } }).list).toEqual({ callbackDate: "2026-12-20", note: "x" });
    expect(callOutcomeEffects({ ...base, outcome: "disc", current: { callbackDate: "2026-11-20", note: "" } }).list?.callbackDate).toBeNull();
  });
  it("Rappeler le… exige une date à venir", () => {
    expect(callOutcomeEffects({ ...base, outcome: "cb" }).error).toBe("Choisis une date");
    expect(callOutcomeEffects({ ...base, outcome: "cb", callbackDate: "2026-12-01" }).error).toBe("Choisis une date à venir");
    const ok = callOutcomeEffects({ ...base, outcome: "cb", callbackDate: "2026-12-15" });
    expect(ok.error).toBeUndefined(); expect(ok.list?.callbackDate).toBe("2026-12-15"); expect(ok.text).toBe("Rappeler le… (15/12/2026)");
  });
  it("Pas intéressé → Not interested, retiré", () => {
    const e = callOutcomeEffects({ ...base, outcome: "no" }); expect(e.status).toBe("Not interested"); expect(e.list).toBeNull();
  });
  it("Mauvais numéro : bascule sur le n° secondaire et reste en liste, sinon retiré", () => {
    const sw = callOutcomeEffects({ ...base, outcome: "bad", contact: { ...base.contact, phone2: "+33 1 22 | +33 1 33" } });
    expect(sw.badPhones).toEqual(["+33 6 11 22 33 44"]); expect(sw.phone).toBe("+33 1 22"); expect(sw.phone2).toBe("+33 1 33"); expect(sw.switchedToSecondary).toBe(true); expect(sw.list).toEqual({ callbackDate: null, note: "" }); expect(sw.status).toBeNull();
    const rm = callOutcomeEffects({ ...base, outcome: "bad" }); expect(rm.list).toBeNull(); expect(rm.text).toBe("Mauvais numéro de téléphone : +33 6 11 22 33 44");
  });
  it("dueState, addDays, réglages, telHref", () => {
    expect(dueState(null, today)).toBe("none"); expect(dueState("2026-12-05", today)).toBe("late"); expect(dueState(today, today)).toBe("today"); expect(dueState("2026-12-07", today)).toBe("later");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");

    expect(telHref("00 33 6 11")).toBe("+33611"); expect(telHref("+33 (0)6")).toBe("+3306");
  });
});

describe("events", () => {
  it("statut après rencontre", () => {
    expect(statusAfterEncounter("Contacté", "rdv", STATUS_RANK)).toBe("RDV confirmé");
    expect(statusAfterEncounter("Contacté", "int", STATUS_RANK)).toBe("Ok pour RDV");
    expect(statusAfterEncounter("RDV confirmé", "int", STATUS_RANK)).toBeNull();
    expect(statusAfterEncounter("Ok pour RDV", "no", STATUS_RANK)).toBe("Not interested");
    expect(statusAfterEncounter("Pas adressé", "chat", STATUS_RANK)).toBe("Contacté");
    expect(statusAfterEncounter("Contacté", "chat", STATUS_RANK)).toBeNull();
    expect(encounterText("Veeva Summit 2026", "int", " bla ")).toBe("Veeva Summit 2026 · Intéressé · bla");
  });
  it("évènement courant par défaut", () => {
    const ev = [{ id: "old", dateFrom: "2026-01-01" }, { id: "soon", dateFrom: "2026-12-10" }, { id: "later", dateFrom: "2027-01-05" }, { id: "nodate", dateFrom: null }];
    expect(defaultEventId(ev, {}, today)).toBe("soon");
    expect(defaultEventId([ev[0], ev[3]], { nodate: 5, old: 2 }, today)).toBe("nodate");
  });
  it("déjà rencontré en RDV", () => {
    expect(metInfo({ rdvDates: [], notionNotes: 0, status: "Contacté", accountOwner: "BL" })).toBeNull();
    const m = metInfo({ rdvDates: [{ date: "2026-11-27", by: "BL" }, { date: "2026-12-04", by: "PM" }], notionNotes: 2, status: "RDV confirmé", accountOwner: "BL" })!;
    expect(m.why).toEqual(["RDV le 04/12/2026", "2 notes Notion"]); expect(m.who).toEqual(["BL", "PM"]); expect(m.rdvDate).toBe("2026-12-04");
    expect(metInfo({ rdvDates: [], notionNotes: 0, status: "RDV confirmé", accountOwner: "PM" })).toEqual({ why: ["statut RDV confirmé"], who: ["PM"], rdvDate: "" });
  });
});

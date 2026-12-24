import { describe, it, expect } from "vitest";
import { stepDueDate, stepWindowEnd, renderVars, linksToHtml, linksToPlain, evalWhen, tzForCountry, isHoliday, easter, nextSendSlot, localParts, zonedTime, dailyCap, normalizeOutreachSettings, DEFAULT_OUTREACH_SETTINGS, sanitizeSteps, criteriaLabel, firstEmailSubject, stepLabel, dayLabel } from "./outreach";
import { OUTREACH_TEMPLATE_SEED as templates } from "./outreach";

describe("outreach · jours et variables", () => {
  it("date due depuis J+0, avec décalage et ancrage négatif", () => {
    expect(stepDueDate("2027-01-05", { type: "email", day: 5, when: "always" })).toBe("2027-01-10");
    expect(stepDueDate("2027-01-05", { type: "email", day: 5, when: "always" }, 3)).toBe("2027-01-13");
    expect(stepDueDate("2027-01-21", { type: "email", day: -15, when: "always" })).toBe("2027-01-06");
    expect(stepWindowEnd("2027-01-05", { type: "task", task: "call", day: 7, dayTo: 19, when: "always" })).toBe("2027-01-24");
  });
  it("variables et liens", () => {
    expect(renderVars("Hi {{FirstName}}, {{Company}} / {{Sender}} {{Teams link}}", { FirstName: "Anna", Company: "Roche", Sender: "Paul" })).toBe("Hi Anna, Roche / Paul {{Teams link}}");
    expect(linksToHtml("See [here](https://x.io/a?b=1) & more\n\nBye")).toBe('<p>See <a href="https://x.io/a?b=1">here</a> &amp; more</p>\n<p>Bye</p>');
    expect(linksToPlain("See [here](https://x.io)")).toBe("See here https://x.io");
  });
  it("conditions", () => {
    const c = { connected: false, callConnected: false, participation: "" as const, meeting: false };
    expect(evalWhen("always", c)).toBe(true); expect(evalWhen("notconnected", c)).toBe(true); expect(evalWhen("notconnected", { ...c, connected: true })).toBe(false);
    expect(evalWhen("nocall", { ...c, callConnected: true })).toBe(false); expect(evalWhen("registered", c)).toBe(false); expect(evalWhen("registered", { ...c, participation: "registered" })).toBe(true);
    expect(evalWhen("attended", { ...c, participation: "attended" })).toBe(true); expect(evalWhen("noshow", { ...c, participation: "noshow" })).toBe(true); expect(evalWhen("nomeeting", { ...c, meeting: true })).toBe(false);
  });
  it("libellés", () => {
    expect(stepLabel({ type: "task", task: "call", day: 7, when: "always" })).toBe("Cold call (Chasse)");
    expect(dayLabel({ type: "task", day: 7, dayTo: 19, when: "always" })).toBe("J+7 à J+19"); expect(dayLabel({ type: "email", day: -15, when: "always" })).toBe("J-15");
    expect(criteriaLabel({ eventId: "e1", participation: "notmet", lastContact: "never_or_months", months: 6, countries: ["France", "Spain"], keyPeople: true }, { event: () => "Veeva Summit 2026" })).toBe("Évènement : Veeva Summit 2026 · non rencontrés · jamais contactés ou pas depuis 6 mois · 2 pays · key people");
  });
});

describe("outreach · fenêtre, rythme, plafonds", () => {
  const S = DEFAULT_OUTREACH_SETTINGS; const rnd = () => 0.5; // écart = 4 + floor(0.5 * 8) = 8 min
  it("fuseaux et fériés", () => {
    expect(tzForCountry("Germany")).toBe("Europe/Berlin"); expect(tzForCountry("Nulle part")).toBe("Europe/Paris");
    expect(easter(2027)).toBe("2027-03-28"); expect(isHoliday("2027-03-29", "France")).toBe(true); expect(isHoliday("2027-03-29", "Spain")).toBe(false); expect(isHoliday("2027-03-26", "Spain")).toBe(true);
    expect(isHoliday("2027-07-14", "France")).toBe(true); expect(isHoliday("2027-07-14", "Germany")).toBe(false);
  });
  it("heure locale et retour en instant", () => {
    const d = zonedTime("2027-01-05", "09:30", "Europe/Paris"); expect(localParts(d, "Europe/Paris")).toEqual({ ymd: "2027-01-05", hm: "09:30", dow: 2 }); expect(d.toISOString()).toBe("2027-01-05T08:30:00.000Z");
    expect(localParts(zonedTime("2027-07-05", "09:30", "Europe/Paris"), "UTC").hm).toBe("07:30");
  });
  it("créneau : dans la fenêtre, après l'écart, jamais le week-end ni un jour férié", () => {
    const tue = zonedTime("2027-01-05", "10:00", "Europe/Paris");
    expect(nextSendSlot(tue, S, "France", null, rnd).toISOString()).toBe(tue.toISOString());
    expect(nextSendSlot(tue, S, "France", tue, rnd).toISOString()).toBe(new Date(tue.getTime() + 8 * 60000).toISOString());
    // 19 h un mardi → mercredi 08:30
    expect(localParts(nextSendSlot(zonedTime("2027-01-05", "19:00", "Europe/Paris"), S, "France", null, rnd), "Europe/Paris")).toEqual({ ymd: "2027-01-06", hm: "08:30", dow: 3 });
    // samedi → lundi
    expect(localParts(nextSendSlot(zonedTime("2027-01-09", "10:00", "Europe/Paris"), S, "France", null, rnd), "Europe/Paris").ymd).toBe("2027-01-11");
    // 14 juillet en France → 15 juillet ; pas férié en Allemagne
    expect(localParts(nextSendSlot(zonedTime("2027-07-14", "10:00", "Europe/Paris"), S, "France", null, rnd), "Europe/Paris").ymd).toBe("2027-07-15");
    expect(localParts(nextSendSlot(zonedTime("2027-07-14", "10:00", "Europe/Berlin"), S, "Germany", null, rnd), "Europe/Berlin").ymd).toBe("2027-07-14");
    // avant 8 h 30 → 8 h 30 le même jour
    expect(localParts(nextSendSlot(zonedTime("2027-01-05", "07:00", "Europe/Madrid"), S, "Spain", null, rnd), "Europe/Madrid").hm).toBe("08:30");
  });
  it("plafonds et montée en charge", () => {
    expect(dailyCap("email", S, "2027-01-01", "2027-01-05")).toBe(40);
    expect(dailyCap("invite", S, "2027-01-01", "2027-01-05")).toBe(5); expect(dailyCap("invite", S, "2027-01-01", "2027-01-20")).toBe(15); expect(dailyCap("invite", S, "2027-01-01", "2027-06-01")).toBe(20);
    expect(dailyCap("invite", S, null, "2027-01-05")).toBe(20);
  });
  it("réglages normalisés", () => {
    const s = normalizeOutreachSettings({ gapMin: 10, gapMax: 5, window: { from: "9h", days: [1, 2, 9] }, caps: { email: 12 }, dryRun: false, testEmails: [" a@b.c ", 3] });
    expect(s.gapMin).toBe(10); expect(s.gapMax).toBe(10); expect(s.window.from).toBe("08:30"); expect(s.window.days).toEqual([1, 2]); expect(s.caps.email).toBe(12); expect(s.caps.invite).toBe(20); expect(s.dryRun).toBe(false); expect(s.testEmails).toEqual(["a@b.c"]);
  });
});

describe("outreach · templates de Paul", () => {
  it("les 4 templates se chargent et leurs étapes passent la validation sans perte", () => {
    expect(templates).toHaveLength(4);
    for (const t of templates) { const steps = sanitizeSteps(t.steps); expect(steps.length).toBe(t.steps.length); for (const s of steps) expect(s.type === "branch" ? s.yes && s.no : s.versions?.length).toBeTruthy(); }
    expect(firstEmailSubject(sanitizeSteps(templates[0].steps))).toBe("Founder of SecondBrain / {{Company}}");
    expect(firstEmailSubject(sanitizeSteps(templates[3].steps))).toBe("You're invited: SecondBrain Agents for Veeva Vault (21 Jan)");
    const w = templates[3]; expect(w.anchor?.date).toBe("2027-01-21"); expect(sanitizeSteps(w.steps)[0].day).toBe(-15);
  });
});

import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  AiError, MockProvider, createProvider, providerName, describeAiConfig, extractJson, RETRY_SUFFIX,
  contactSummaryPrompt, accountSummaryPrompt, eventBriefPrompt, noteContextPrompt, suggestionsPrompt,
  contactSummarySchema, suggestionsSchema, noteContextSchema,
  cleanSections, formatNoteContext, orgLines, suggestionsClean, pendingSuggestions, ixLines, PERSONA_SUMMARY,
} from "@sbcrm/ai";

const account = { name: "Pharma SA", statusLabel: "2. Qualifié", ownerName: "Boris", region: "EMEA", country: "France", industry: "Pharma", employees: "1200", reps: "", crm: "Veeva", nba: "", rfp: "", vr: "", mk: "", notes: "Compte clé" };
const ix = [{ date: "2026-03-12", type: "Call", outcomeLabel: "RDV pris", contactName: "Yann Peoc'h", byName: "Boris", text: "Intéressé par le voice assistant" }];

describe("fournisseur IA : sélection par variable d'environnement", () => {
  it("mock, none et valeur inconnue", () => {
    expect(providerName({ AI_PROVIDER: "mock" } as NodeJS.ProcessEnv)).toBe("mock");
    expect(createProvider({ AI_PROVIDER: "none" } as NodeJS.ProcessEnv)).toBeNull();
    expect(createProvider({} as NodeJS.ProcessEnv)).toBeNull();
    expect(providerName({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBe("azure-foundry");
    expect(() => createProvider({ AI_PROVIDER: "gpt" } as NodeJS.ProcessEnv)).toThrow(/AI_PROVIDER=gpt inconnu/);
  });
  it("refuse une configuration incomplète sans appeler le réseau", () => {
    expect(() => createProvider({ AI_PROVIDER: "anthropic" } as NodeJS.ProcessEnv)).toThrow(/ANTHROPIC_API_KEY/);
    expect(() => createProvider({ AI_PROVIDER: "azure-foundry" } as NodeJS.ProcessEnv)).toThrow(/AZURE_FOUNDRY_ENDPOINT/);
    expect(() => createProvider({ AI_PROVIDER: "azure-foundry", AZURE_FOUNDRY_ENDPOINT: "https://x.services.ai.azure.com/anthropic", AZURE_FOUNDRY_API_KEY: "k" } as NodeJS.ProcessEnv)).toThrow(/AI_MODEL_FAST/);
    expect(() => createProvider({ AI_PROVIDER: "azure-openai" } as NodeJS.ProcessEnv)).toThrow(/AZURE_OPENAI_ENDPOINT/);
    const p = createProvider({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-test", AI_MODEL_DEFAULT: "claude-haiku-5-5" } as NodeJS.ProcessEnv);
    expect(p?.name).toBe("anthropic");
    const f = createProvider({ AI_PROVIDER: "azure-foundry", AZURE_FOUNDRY_ENDPOINT: "https://x.services.ai.azure.com/anthropic", AZURE_FOUNDRY_API_KEY: "k", AI_MODEL_DEFAULT: "claude-sonnet-5-5-deploy" } as NodeJS.ProcessEnv);
    expect(f?.name).toBe("azure-foundry");
  });
  it("décrit la configuration sans secret", () => {
    const d = describeAiConfig({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-secret", AI_MODEL_DEFAULT: "m" } as NodeJS.ProcessEnv);
    expect(d.auth).toBe("clé API"); expect(JSON.stringify(d)).not.toContain("sk-secret");
    expect(describeAiConfig({ AI_PROVIDER: "azure-foundry" } as NodeJS.ProcessEnv).auth).toMatch(/identité managée/);
  });
});

describe("fournisseur simulé, validation Zod et relance", () => {
  const schema = z.object({ a: z.number() });
  it("valide la réponse et relance une fois sur JSON invalide", async () => {
    const m = new MockProvider().reply("pas du json", '```json\n{"a": 2}\n```');
    const r = await m.generateJson({ feature: "t", system: "s", prompt: "p", schema, tier: "fast" });
    expect(r.data).toEqual({ a: 2 }); expect(r.attempts).toBe(2);
    expect(m.calls[1].prompt).toBe("p" + RETRY_SUFFIX);
  });
  it("échoue après la seconde réponse invalide", async () => {
    const m = new MockProvider().reply({ a: "x" }, { b: 1 });
    await expect(m.generateJson({ feature: "t", system: "s", prompt: "p", schema, tier: "fast" })).rejects.toMatchObject({ code: "invalid_json" });
    expect(m.calls).toHaveLength(2);
  });
  it("ne relance pas sur une autre erreur", async () => {
    const m = new MockProvider().reply(new AiError("quota", "rate_limited"), { a: 1 });
    await expect(m.generateJson({ feature: "t", system: "s", prompt: "p", schema, tier: "fast" })).rejects.toMatchObject({ code: "rate_limited" });
    expect(m.calls).toHaveLength(1);
  });
  it("mode démo : réponse plausible par usage", async () => {
    const m = createProvider({ AI_PROVIDER: "mock" } as NodeJS.ProcessEnv)!;
    const r = await m.generateJson({ feature: "contact_summary", system: "", prompt: "", schema: contactSummarySchema, tier: "default" });
    expect(cleanSections(r.data).length).toBeGreaterThan(0);
  });
  it("extractJson tolère le texte autour", () => {
    expect(extractJson('Voici : {"x":1} voilà')).toEqual({ x: 1 });
    expect(() => extractJson("rien")).toThrow(AiError);
  });
});

describe("prompts repris de l'ancienne app", () => {
  it("synthèse contact : persona, données et consignes", () => {
    const { system, prompt } = contactSummaryPrompt({
      contact: { name: "Yann Peoc'h", title: "Head of CRM", statusLabel: "RDV confirmé", categoryLabel: "Commercial excellence", channelLabel: "Call", eventLabels: ["Veeva Summit"], country: "France", notes: "x".repeat(2000) },
      account: { name: "Pharma SA", industry: "Pharma", crm: "Veeva" }, encounters: [{ date: "2026-05-02", outcomeLabel: "RDV pris", note: "stand" }], interactions: ix, notionNotes: [{ title: "Catch up", text: "Projet NBA" }],
    });
    expect(system).toBe(PERSONA_SUMMARY);
    expect(prompt).toContain("CONTACT : Yann Peoc'h · Head of CRM · Pharma SA (Pharma, CRM Veeva)");
    expect(prompt).toContain("Événements : Veeva Summit");
    expect(prompt).toContain("2026-05-02 · RDV pris : stand");
    expect(prompt).toContain("- 2026-03-12 · Call (RDV pris) · Yann Peoc'h · par Boris : Intéressé par le voice assistant");
    expect(prompt).toContain("### Catch up\nProjet NBA");
    expect(prompt).toContain("Notes du CRM : " + "x".repeat(1500) + "…");
    expect(prompt).toContain('{"title":"Rôle & périmètre"'); expect(prompt).toContain("Ne parle pas de risques, ne propose pas de prochaine étape.");
  });
  it("synthèse compte et brief salon", () => {
    const a = accountSummaryPrompt({ account, contactsTotal: 12, engaged: [{ name: "Yann", title: "Head", statusLabel: "RDV confirmé", nIx: 3 }], interactions: ix, pages: [], notes: [] }).prompt;
    expect(a).toContain("COMPTE : Pharma SA · statut 2. Qualifié · owner Boris · EMEA / France");
    expect(a).toContain("12 contacts au total. Contacts engagés :\n- Yann · Head · RDV confirmé · 3 interactions");
    expect(a).toContain("Fiche(s) Notion du compte :\naucune");
    expect(a).toContain('"Produits & aires thérapeutiques"');
    const e = eventBriefPrompt({ account, met: [{ name: "Yann", title: "Head", why: ["RDV le 12/03/2026 (Boris)"] }], interactions: ix, pages: [], notes: [] });
    expect(e.prompt).toContain("Écris un brief express du compte Pharma SA");
    expect(e.prompt).toContain("Personnes déjà rencontrées :\n- Yann · Head · RDV le 12/03/2026 (Boris)");
    expect(e.prompt).toContain("1 à 2 puces par section, 15 mots maximum chacune.");
  });
  it("brief « Contexte » : organigramme et mise en forme Markdown", () => {
    const p = { who: "Yann Peoc'h (Head of CRM)", categoryLabel: "Digital", chain: ["Marie (VP)"], reports: ["Luc", "Ana"], peers: ["Paul"], sameDomain: [] };
    expect(orgLines(p)).toBe("Personne : Yann Peoc'h (Head of CRM) · catégorie Digital\nHiérarchie au-dessus : Marie (VP)\nÉquipe directe (N-1) : Luc ; Ana\nPairs (même manager) : Paul");
    expect(orgLines({ ...p, chain: [], reports: [], peers: [], sameDomain: ["Zoé"] })).toContain("Autres contacts du même domaine dans le compte (liens hiérarchiques non renseignés) : Zoé");
    const { prompt } = noteContextPrompt({ noteType: "RDV", date: "2026-06-01", account: { ...account, notes: "" }, interactions: ix, pages: [], notes: [], people: [p] });
    expect(prompt).toContain("Prépare la section « Contexte » d'une note de RDV avec Pharma SA prévu le 2026-06-01.");
    expect(prompt).toContain("Organisation connue dans le CRM :\nPersonne : Yann Peoc'h");
    expect(prompt).toContain("l'organigramme autour de la personne");
    const md = formatNoteContext(noteContextSchema.parse({ conversations: ["12/03 : call avec Yann", "Aucune information disponible"], crm: "Veeva CRM", reps: "non renseigné", ta: [], org: ["Reporte à Marie"] }), { people: ["Yann Peoc'h"], date: "01/06/2026" });
    expect(md).toBe("### ✦ Brief IA · 01/06/2026\n**Dernières conversations avec le compte**\n- 12/03 : call avec Yann\n\n**Solution CRM en place** : Veeva CRM\n\n\n**Organigramme de Yann Peoc'h**\n- Reporte à Marie");
    expect(formatNoteContext({ conversations: [], crm: "", reps: "", ta: [], org: [] }, { people: [] })).toBe("");
  });
  it("suggestions : extraction stricte, filtrage et validation", () => {
    const { system, prompt } = suggestionsPrompt({ account: { name: "Pharma SA", current: { sa: "", crm: "Veeva", nba: "", rfp: "", vr: "", mk: "" }, notes: "" }, knownValues: { crm: ["Veeva", "Salesforce"] }, contactNotes: [{ name: "Yann", title: "Head", notes: "utilise Aktana" }], interactions: [{ date: "2026-03-12", type: "Call", contactName: "Yann", text: "1200 reps France" }], pages: [], notes: [] });
    expect(system).toBe("Tu analyses les notes commerciales d'un compte pharma prospect pour SecondBrain.");
    expect(prompt).toContain("CRM (champ crm) : valeurs déjà utilisées dans le CRM → Veeva, Salesforce");
    expect(prompt).toContain("Valeurs actuelles du compte Pharma SA : sa=(vide) · crm=Veeva");
    expect(prompt).toContain("- [2026-03-12 · Call · Yann] 1200 reps France");
    const items = suggestionsClean(suggestionsSchema.parse({ suggestions: [{ field: "nba", value: " Aktana ", evidence: "utilise Aktana", source: "Note Yann" }, { field: "crm", value: "Veeva", evidence: "", source: "" }, { field: "zz", value: "x", evidence: "", source: "" }, { field: "sa", value: "", evidence: "", source: "" }] }));
    expect(items).toEqual([{ f: "nba", v: "Aktana", ev: "utilise Aktana", src: "Note Yann" }, { f: "crm", v: "Veeva", ev: "", src: "" }]);
    expect(pendingSuggestions(items, { crm: "veeva", nba: "" }, [])).toEqual([items[0]]);
    expect(pendingSuggestions(items, { crm: "", nba: "" }, ["nba|aktana"])).toEqual([items[1]]);
  });
  it("cleanSections filtre les puces vides et « aucune information »", () => {
    expect(cleanSections({ sections: [{ title: "Synthèse", bullets: ["x"] }, { title: "Rôle", bullets: ["Aucune information disponible", "Head of CRM", " "] }, { title: "Vide", bullets: [] }] })).toEqual([{ title: "Rôle", bullets: ["Head of CRM"] }]);
    expect(ixLines([], 5)).toBe("");
  });
});

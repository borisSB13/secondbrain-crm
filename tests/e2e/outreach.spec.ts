import { test, expect, type Page } from "@playwright/test";
import { contactsIndex, type IndexContact } from "./helpers";

/** Attend la fin d'un passage du moteur lancé depuis Envois planifiés. */
async function tick(page: Page) {
  await page.goto("/outreach/envois");
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), page.getByRole("button", { name: "Lancer un passage" }).click()]);
  await expect(page.getByText(/Passage du moteur/)).toBeVisible();
}

test("outreach : template, campaign par ajout manuel en mode essai, envoi simulé, cold call dans Chasse et la Party, message personnalisé, RDV qui arrête la campaign", async ({ page, request }) => {
  test.setTimeout(240_000);
  const rows = await contactsIndex(request);
  // un contact avec email et LinkedIn, hors de toute campaign, dont le compte appartient à Boris
  const pool = rows.filter((r) => r.em && r.li && r.te && r.ao === "BL" && !r.cl.includes("BL") && r.ln.length > 2);
  const start = Math.floor(Date.now() / 60000) % Math.max(1, pool.length);
  let c: IndexContact = pool[start]!; expect(c).toBeTruthy();
  let name = `${c.fn} ${c.ln}`; const stamp = Date.now().toString(36);
  page.on("dialog", (d) => d.accept());
  await page.goto("/outreach");
  await page.getByLabel("moi =").selectOption("BL");
  // ménage : campaigns E2E laissées par un passage précédent (brouillon supprimé, campaign en cours arrêtée)
  for (let i = 0; i < 10; i++) {
    await page.goto("/outreach/campaigns");
    const old = page.getByRole("link", { name: /^Campaign E2E / }).first(); if (!(await old.isVisible().catch(() => false))) break;
    await old.click(); await expect(page).toHaveURL(/\/outreach\/campaigns\/[a-z0-9]+/);
    const del = page.getByRole("button", { name: "Supprimer" }); const stop = page.getByRole("button", { name: "Arrêter", exact: true });
    if (await del.isVisible().catch(() => false)) await del.click(); else if (await stop.isVisible().catch(() => false)) await stop.click(); else break;
    await page.waitForTimeout(800);
  }

  // 0. Règles : fenêtre ouverte en permanence pour que l'envoi simulé parte tout de suite, mode essai gardé
  await page.goto("/outreach/regles");
  for (const d of ["S", "D"]) { const b = page.getByRole("button", { name: d, exact: true }); if ((await b.getAttribute("aria-pressed")) !== "true") await b.click(); }
  await page.getByLabel("Début de la fenêtre").fill("00:00"); await page.getByLabel("Fin de la fenêtre").fill("23:59");
  await page.getByLabel("Écart min. (minutes)").fill("1"); await page.getByLabel("Écart max. (minutes)").fill("1");
  const saveRules = page.getByRole("button", { name: "Enregistrer", exact: true });
  if (await saveRules.isEnabled()) { await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), saveRules.click()]); await expect(page.getByText("Règles enregistrées")).toBeVisible(); }

  // 1. Templates : les 4 de Paul sont là ; nouveau template avec email → cold call → email de relance
  await page.goto("/outreach");
  await expect(page.getByRole("link", { name: "Standard Commercial Assistant" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Webinar/ })).toBeVisible();
  await page.getByRole("link", { name: "+ Nouveau template" }).click();
  await page.getByLabel("Nom").fill(`E2E outreach ${stamp}`);
  const step1 = page.locator(".ostep").nth(0);
  await step1.getByLabel("Type d'étape").selectOption("email");
  await step1.getByPlaceholder("Objet de l'email").fill("Hello {{FirstName}} from {{Company}}");
  await step1.getByRole("textbox").last().fill("Hi {{FirstName}},\n\nQuick note from {{Sender}}.");
  await page.getByRole("button", { name: "+ Ajouter une étape" }).click();
  const step2 = page.locator(".ostep").nth(1);
  await step2.getByLabel("Type d'étape").selectOption("call");
  await step2.getByLabel("Jour", { exact: true }).fill("0"); await step2.getByLabel("Jour de fin").fill("5");
  await step2.getByRole("textbox").last().fill("Goal: book a 20-minute intro call with {{FirstName}}.");
  await page.getByRole("button", { name: "+ Ajouter une étape" }).click();
  const step3 = page.locator(".ostep").nth(2);
  await step3.getByLabel("Jour", { exact: true }).fill("10");
  await step3.getByPlaceholder("Objet de l'email").fill("Follow-up {{Company}}");
  await step3.getByRole("textbox").last().fill("Hi {{FirstName}}, following up.");
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), page.getByRole("button", { name: "Enregistrer le template" }).click()]);
  await expect(page).toHaveURL(/\/outreach\/templates\/[a-z0-9]+$/);
  await expect(page.getByText("Enregistré")).toBeVisible();

  // 2. Nouvelle campaign : critères vides, un contact ajouté à la main, aperçu
  await page.goto("/outreach/campaigns/new");
  await page.getByLabel("Template de départ").selectOption({ label: `E2E outreach ${stamp}` });
  await page.getByLabel("Nom (facultatif)").fill(`Campaign E2E ${stamp}`);
  // un contact peut être exclu d'office (déjà en campaign, contacté récemment…) : on en essaie plusieurs
  for (let k = 0; k < 6; k++) {
    c = pool[(start + k) % pool.length]; name = `${c.fn} ${c.ln}`;
    await page.getByLabel("Ajouter un contact à la main").fill(c.ln);
    await page.getByRole("option", { name: new RegExp(c.ln) }).first().click();
    const ok = await expect(page.getByText("1 retenu")).toBeVisible({ timeout: 6000 }).then(() => true, () => false); if (ok) break;
  }
  await expect(page.getByText("1 retenu")).toBeVisible();
  await expect(page.getByText("ajouté à la main")).toBeVisible();
  await page.getByRole("button", { name: /Créer la campaign avec 1 prospect/ }).click();
  await expect(page).toHaveURL(/\/outreach\/campaigns\/[a-z0-9]+\?nouvelle=1/);
  await expect(page.getByText("Brouillon · à lancer")).toBeVisible();
  const campaignUrl = page.url().replace(/\?.*$/, "");

  // 3. Message personnalisé pour ce prospect (étape 3, à venir) depuis le panneau contact
  await page.getByRole("button", { name: "Prospects (1)" }).click();
  await page.getByRole("button", { name: "Personnaliser" }).first().click();
  const drawer = page.getByRole("dialog", { name: `Contact ${name}` });
  await drawer.getByRole("button", { name: "Voir / modifier les messages" }).click();
  const step3Box = drawer.locator(".ostep").filter({ hasText: "3. Email" });
  await step3Box.getByRole("button", { name: "Modifier pour ce prospect" }).click();
  await step3Box.locator("textarea").fill(`Hi ${c.fn}, personal note ${stamp}.`);
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), drawer.getByRole("button", { name: "Enregistrer pour ce prospect" }).click()]);
  await expect(step3Box.getByText("personnalisé")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto(campaignUrl + "?onglet=prospects");
  await expect(page.getByRole("cell", { name: "Personnalisé", exact: true })).toBeVisible();

  // 4. Lancement en mode essai : l'email part (simulé), historique sur la fiche
  await page.goto(campaignUrl + "?onglet=etapes");
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), page.getByRole("button", { name: /Lancer la campaign/ }).first().click()]);
  await expect(page.getByText("En cours", { exact: true }).first()).toBeVisible();
  // l'écart aléatoire (1 min ici) depuis le dernier envoi du même compte peut repousser l'envoi d'une minute
  for (let i = 0; i < 9; i++) { await tick(page); if (await page.getByRole("row").filter({ hasText: name }).getByText("Parti · essai").isVisible().catch(() => false)) break; await page.waitForTimeout(10_000); }
  await expect(page.getByRole("row").filter({ hasText: name }).getByText("Parti · essai")).toBeVisible();
  await tick(page);

  // 5. Chasse : le contact est dans ma liste avec l'origine de la campaign, la fenêtre, le script
  await page.goto("/cold-call?liste=BL");
  const tr = page.locator("tr").filter({ has: page.getByRole("link", { name, exact: true }) });
  await expect(tr.getByText("Outreach", { exact: true })).toBeVisible();
  await expect(tr.getByRole("link", { name: `Campaign E2E ${stamp}` })).toBeVisible();
  await expect(tr.getByText(/Fenêtre jusqu'au .* · essai 0\/3/)).toBeVisible();
  await tr.getByRole("button", { name: "script" }).click();
  await expect(tr.getByText(`Goal: book a 20-minute intro call with ${c.fn}.`)).toBeVisible();
  await expect(page.getByRole("link", { name: /Voice note/ })).toBeVisible();

  // 6. COLD CALL PARTY : label de la campaign et script, puis « RDV fixé » → campaign arrêtée, ligne retirée
  await page.getByRole("button", { name: /COLD CALL PARTY/ }).click();
  const dlg = page.getByRole("dialog", { name: "Cold call party" });
  for (let i = 0; i < 200 && !(await dlg.getByText(name, { exact: true }).first().isVisible().catch(() => false)); i++) await dlg.getByRole("button", { name: "Passer ⏭" }).click();
  await expect(dlg.getByText(`Outreach · Campaign E2E ${stamp} · étape 2`)).toBeVisible();
  await expect(dlg.getByText("Script de la campaign")).toBeVisible();
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), dlg.getByRole("button", { name: /RDV fixé/ }).click()]);
  await page.keyboard.press("Escape");
  await page.goto(campaignUrl + "?onglet=prospects");
  await expect(page.getByText("Arrêté", { exact: true })).toBeVisible();
  await expect(page.getByText("RDV pris (cold call)")).toBeVisible();
  await page.goto("/cold-call?liste=BL");
  await expect(page.locator("tr").filter({ has: page.getByRole("link", { name, exact: true }) })).toHaveCount(0);

  // 7. Historique sur la fiche : email simulé, et la campaign passée listée
  await page.goto(`/contacts?c=${c.id}`);
  await expect(page.getByText(/Email envoyé · Hello .* · mode essai/)).toBeVisible();
  await expect(page.getByText("1 campaign passée")).toBeVisible();

  // ménage : le template de test est retiré de la liste
  await page.goto("/outreach");
  const row = page.getByRole("row").filter({ hasText: `E2E outreach ${stamp}` });
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), row.getByTitle("Retirer").click()]);
  await expect(page.getByRole("row").filter({ hasText: `E2E outreach ${stamp}` })).toHaveCount(0);
});

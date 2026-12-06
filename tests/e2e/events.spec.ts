import { test, expect, type Page, type Locator } from "@playwright/test";

async function clickAction(page: Page, loc: Locator) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), loc.click()]);
}

test("events : rencontre (Live) → résumé → modification → retrait, export CSV", async ({ page, request }) => {
  await page.goto("/events");
  await page.getByLabel("moi =").selectOption("BL");
  const ev = await page.getByLabel("Évènement").inputValue();
  expect(ev).toBeTruthy();
  const marker = `e2e-${Date.now()}`;

  // un compte « À voir » : on le déplie et on marque la première personne rencontrée
  const card = page.locator("section.card").filter({ has: page.getByRole("button", { name: /inscrit/ }) }).first();
  const accName = (await card.locator("div.font-medium").first().innerText()).trim();
  await card.getByRole("button", { name: "Déplier" }).click();
  const person = card.locator("a.font-medium").first();
  const pname = (await person.innerText()).trim();
  await card.getByRole("button", { name: "Marquer rencontré" }).first().click();
  const sheet = page.getByRole("dialog", { name: "Rencontre" });
  await expect(sheet).toContainText(pname);
  await sheet.getByRole("button", { name: "Intéressé", exact: true }).click();
  await sheet.getByPlaceholder("Note rapide").fill(`Note ${marker}`);
  await sheet.getByRole("button", { name: "Follow up à faire" }).click();
  await clickAction(page, sheet.getByRole("button", { name: "Enregistrer" }));
  await expect(sheet).toHaveCount(0);

  // le compte passe dans « Vus » ; la personne est cochée
  await page.getByRole("button", { name: /^Vus/ }).click();
  const seen = page.locator("section.card").filter({ hasText: accName }).first();
  if (await seen.getByRole("button", { name: "Déplier" }).count()) await seen.getByRole("button", { name: "Déplier" }).click();
  await expect(seen.getByRole("button", { name: "Rencontré", exact: true }).first()).toBeVisible();
  await expect(seen.getByRole("button", { name: "Follow up à faire" }).first()).toBeVisible();

  // historique du contact : une interaction « Événement »
  const href = await seen.getByRole("link", { name: pname, exact: true }).first().getAttribute("href");
  await page.goto(href!);
  await expect(page.getByText(`Intéressé · Note ${marker}`)).toBeVisible();

  // Résumé : la société apparaît, le fil contient la personne ; modification du résultat
  await page.goto(`/events?ev=${encodeURIComponent(ev)}&mode=sum`);
  await expect(page.getByText(`Note ${marker}`).first()).toHaveCount(0); // replié par défaut
  await page.getByPlaceholder("Rechercher une personne").fill(marker);
  const row = page.locator("tr").filter({ hasText: accName }).first();
  await row.click();
  await expect(page.getByText(`Note ${marker}`).first()).toBeVisible();
  await page.getByTitle("Modifier le résultat et la note").first().click();
  await page.getByRole("button", { name: "RDV pris" }).last().click();
  await clickAction(page, page.getByRole("button", { name: "Enregistrer" }));
  await expect(page.locator("tr").filter({ hasText: accName }).first().getByText("RDV pris")).toBeVisible();

  // export CSV contient la note
  const r = await request.get(`/api/events/export?ev=${encodeURIComponent(ev)}`);
  expect(r.ok()).toBe(true);
  expect(await r.text()).toContain(`Note ${marker}`);

  // Duel et Photos s'affichent
  await page.goto(`/events?ev=${encodeURIComponent(ev)}&mode=duel`);
  await expect(page.getByText("manches gagnées sur 6")).toBeVisible();
  await page.goto(`/events?ev=${encodeURIComponent(ev)}&mode=photos`);
  await expect(page.getByText("Photos des Key People")).toBeVisible();

  // nettoyage : retrait de la rencontre (Live), suppression de l'interaction, statut restauré non géré (test sur base de dev)
  await page.goto(`/events?ev=${encodeURIComponent(ev)}`);
  await page.getByPlaceholder("Je viens de parler à").fill(pname);
  page.once("dialog", (d) => d.accept());
  await clickAction(page, page.getByRole("button", { name: "Rencontré", exact: true }).first());
  await page.goto(href!);
  page.once("dialog", (d) => d.accept());
  await clickAction(page, page.locator("li").filter({ hasText: marker }).first().getByRole("button", { name: "Supprimer" }));
  await expect(page.getByText(marker)).toHaveCount(0);
});

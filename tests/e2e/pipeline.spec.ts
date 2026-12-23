import { test, expect, type Page, type Locator } from "@playwright/test";

/** Glisser-déposer HTML5 : mouvements de souris explicites (dragstart → dragover → drop). */
async function drag(page: Page, src: Locator, dst: Locator) {
  const sb = (await src.boundingBox())!, db = (await dst.boundingBox())!;
  await page.mouse.move(sb.x + sb.width / 2, sb.y + 10); await page.mouse.down();
  await page.mouse.move(sb.x + sb.width / 2 + 20, sb.y + 20, { steps: 5 }); await page.mouse.move(db.x + db.width / 2, db.y + 60, { steps: 10 });
  await page.waitForTimeout(150); await page.mouse.up();
}

test("pipeline : création, kanban, trimestre, tableau, historique, suppression annulable, admin", async ({ page }) => {
  const name = `Deal e2e ${Date.now()}`; const year = String(new Date().getFullYear());
  await page.goto("/pipeline");
  await page.getByRole("group", { name: "Vue" }).getByRole("button", { name: "Kanban" }).click();
  await page.getByRole("group", { name: "Année" }).getByRole("button", { name: year }).click();
  await page.getByRole("group", { name: "Statut" }).getByRole("button", { name: "Tous statuts" }).click();
  // création avec validations
  await page.getByRole("button", { name: "+ Deal" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByRole("button", { name: "Créer le deal" }).click();
  await expect(dlg.getByText("Donne un nom au deal")).toBeVisible();
  await dlg.getByLabel("Nom du deal").fill(name);
  await dlg.getByRole("button", { name: "Créer le deal" }).click();
  await expect(dlg.getByText("Indique la signature prévue : trimestre et année")).toBeVisible();
  // compte : la liste du sélecteur passe au-dessus de la pop-up et la recherche fonctionne
  await dlg.getByRole("button", { name: "Compte" }).click();
  await page.locator(".ppick-list input").fill("a");
  await expect(page.locator(".ppick-it").first()).toBeVisible();
  const accName = (await page.locator(".ppick-it").first().innerText()).split("\n")[0];
  await page.locator(".ppick-it").first().click();
  await expect(dlg.getByRole("button", { name: "Compte" })).toContainText(accName);
  await dlg.getByLabel("Trimestre").selectOption("Q1"); await dlg.getByLabel("Année").selectOption(year);
  await dlg.getByLabel("PS en k€").fill("12,5"); await dlg.getByLabel("ARR en k€").fill("40");
  await dlg.getByRole("button", { name: "Créer le deal" }).click();
  const card = page.locator(".dealcard", { hasText: name });
  await expect(card).toBeVisible();
  await expect(card.locator(".amts")).toContainText("40 k€"); await expect(card.locator(".amts")).toContainText("12,5 k€");
  await expect(card.locator(".acc")).toContainText(accName);
  await expect(page.locator("section[aria-label='Étape Discovery']").locator(".dealcard", { hasText: name })).toBeVisible();
  // kanban : Discovery → Evaluation par glisser-déposer, puis historique dans l'éditeur
  await drag(page, card, page.locator("section[aria-label='Étape Evaluation']"));
  await expect(page.locator("section[aria-label='Étape Evaluation']").locator(".dealcard", { hasText: name })).toBeVisible();
  await expect(page.locator(".toast")).toContainText("→ Evaluation");
  await page.reload();
  await expect(page.locator("section[aria-label='Étape Evaluation']").locator(".dealcard", { hasText: name })).toBeVisible();
  await card.click();
  await expect(page.locator(".dealhist li").first()).toContainText("Discovery → Evaluation");
  await page.getByRole("button", { name: "Annuler" }).click();
  // par trimestre : Q1 → Q2
  await page.getByRole("group", { name: "Vue" }).getByRole("button", { name: "Par trimestre" }).click();
  await drag(page, page.locator(`section[aria-label='Q1 ${year}']`).locator(".dealcard", { hasText: name }), page.locator(`section[aria-label='Q2 ${year}']`));
  await expect(page.locator(`section[aria-label='Q2 ${year}']`).locator(".dealcard", { hasText: name })).toBeVisible();
  // tableau : ligne, pondéré ARR = 40 × 25 % = 10 k€
  await page.getByRole("group", { name: "Vue" }).getByRole("button", { name: "Tableau" }).click();
  const row = page.locator(".dealtable tbody tr", { hasText: name });
  await expect(row).toContainText("Evaluation"); await expect(row).toContainText(`Q2 ${year}`); await expect(row).toContainText("25 %"); await expect(row).toContainText("10 k€");
  // suppression annulable
  await row.click();
  await page.getByRole("button", { name: "Supprimer le deal" }).click();
  await expect(row).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("Deal supprimé");
  await page.locator(".toast").getByRole("button", { name: "Annuler" }).click();
  await expect(row).toBeVisible();
  await row.click(); await page.getByRole("button", { name: "Supprimer le deal" }).click();
  await expect(row).toHaveCount(0);
  // admin
  await page.goto("/admin/pipeline");
  await expect(page.getByRole("heading", { name: "Pipeline" })).toBeVisible();
  await expect(page.getByLabel("Probabilité Nego")).toHaveValue("50");
});

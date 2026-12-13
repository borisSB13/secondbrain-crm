import { test, expect } from "@playwright/test";
import { accountWithContacts } from "./helpers";

/**
 * Étape (d) : les écrans IA avec le fournisseur simulé (AI_PROVIDER=mock côté serveur).
 * Le test est ignoré si l'IA est désactivée sur le serveur testé.
 */
test.describe("couche IA", () => {
  test("résumé contact, résumé compte, suggestions et brief salon", async ({ page, request }) => {
    const admin = await request.get("/admin/ia");
    const html = await admin.text();
    test.skip(!/<code>mock<\/code>/.test(html), "AI_PROVIDER=mock requis pour ce test");
    const { account, contacts } = await accountWithContacts(request);
    const c = contacts[0];

    // Contact : génération puis affichage des sections et du pied « Généré le … ».
    await page.goto(`/contacts?c=${c.id}`);
    const box = page.getByRole("dialog").getByRole("region", { name: "Résumé IA" });
    await box.getByRole("button", { name: /Générer le résumé|Mettre à jour/ }).click();
    await expect(box.getByText(/Généré le/)).toBeVisible({ timeout: 30_000 });
    await expect(box.getByRole("listitem").first()).toBeVisible();
    await expect(box.getByRole("button", { name: "↻ Mettre à jour" })).toBeVisible();

    // Compte : résumé, puis analyse des notes (suggestions) et brief salon.
    await page.goto(`/comptes/${account.id}`);
    const abox = page.getByRole("region", { name: "Résumé IA du compte" });
    await abox.getByRole("button", { name: /Générer le résumé|Mettre à jour/ }).click();
    await expect(abox.getByText(/Généré le/)).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: /Analyser les notes|Réanalyser/ }).click();
    await expect(page.getByText(/Analyse terminée|à valider/)).toBeVisible({ timeout: 30_000 });
    const bbox = page.getByRole("region", { name: "Brief salon" });
    await bbox.getByRole("button", { name: /Générer le résumé|Mettre à jour/ }).click();
    await expect(bbox.getByText(/Généré le/)).toBeVisible({ timeout: 30_000 });

    // Admin › IA : les appels sont journalisés.
    await page.goto("/admin/ia");
    await expect(page.getByText("Synthèse contact").first()).toBeVisible();
    await expect(page.getByText("Suggestions de champs").first()).toBeVisible();
    await expect(page.getByText("Brief salon").first()).toBeVisible();
  });

  test("fenêtre Brief dans Events › Live", async ({ page, request }) => {
    const html = await (await request.get("/admin/ia")).text();
    test.skip(!/<code>mock<\/code>/.test(html), "AI_PROVIDER=mock requis pour ce test");
    await page.goto("/events");
    const btn = page.getByRole("button", { name: /^Brief IA / }).first();
    await btn.click();
    const dlg = page.getByRole("dialog", { name: /^Brief / });
    await expect(dlg).toBeVisible();
    await expect(dlg.getByText(/Généré le/)).toBeVisible({ timeout: 30_000 });
    await expect(dlg.getByRole("button", { name: "↻ Régénérer" })).toBeVisible();
    await dlg.getByRole("button", { name: "Fermer", exact: true }).click();
    await expect(dlg).toBeHidden();
  });
});

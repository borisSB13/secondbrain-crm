import { test, expect } from "@playwright/test";
import { accountWithContacts, contactsIndex } from "./helpers";
import type { Page, Locator } from "@playwright/test";

/** Clique et attend la fin de l'action serveur (POST) avant de continuer. */
async function clickAction(page: Page, loc: Locator) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), loc.click()]);
}

/**
 * La fiche contact n'existe qu'en panneau latéral : l'ancienne URL /contacts/<id> redirige vers la page du compte
 * avec le panneau ouvert (?c=<id>).
 */
test("fiche contact : l'URL /contacts/<id> ouvre le panneau sur la page du compte, étoile key people (aller-retour)", async ({ page, request }) => {
  const { account, contacts } = await accountWithContacts(request, 2);
  const c = contacts[0];
  await page.goto(`/contacts/${c.id}`);
  await expect(page).toHaveURL(new RegExp(`/comptes/${account.id}\\?c=${c.id}`));
  const drawer = page.getByRole("dialog");
  await expect(drawer.locator("h3")).toContainText(`${c.fn} ${c.ln}`);
  await expect(drawer.getByRole("link", { name: "Fiche complète ↗" })).toHaveCount(0);
  const star = drawer.locator("h3 button[aria-pressed]");
  const before = (await star.getAttribute("aria-pressed")) === "true";
  await clickAction(page, star);
  await expect(star).toHaveAttribute("aria-pressed", String(!before));
  await page.reload();
  await expect(page.getByRole("dialog").locator("h3 button[aria-pressed]")).toHaveAttribute("aria-pressed", String(!before));
  await clickAction(page, page.getByRole("dialog").locator("h3 button[aria-pressed]"));
  await expect(page.getByRole("dialog").locator("h3 button[aria-pressed]")).toHaveAttribute("aria-pressed", String(before));
});

test("interaction avec plusieurs participants : création, affichage chez chacun, modification, suppression", async ({ page, request }) => {
  const { account, contacts } = await accountWithContacts(request, 2);
  const [main, other] = contacts;
  const marker = `e2e-${Date.now()}`;

  await page.goto(`/contacts?c=${main.id}`);
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("button", { name: "Call", exact: true }).click();
  await drawer.getByLabel("Note", { exact: true }).fill(`Appel de test ${marker}`);
  await drawer.getByRole("button", { name: "Ajouter l'interaction" }).click();
  const block = drawer.locator("li").filter({ hasText: marker }).first();
  await expect(block).toBeVisible();

  // Modification : issue de l'appel + participant secondaire
  await block.getByRole("button", { name: "Modifier l'interaction" }).click();
  const form = drawer.locator("form").filter({ has: page.locator('input[name="contactId"]') });
  await form.locator('select[name="callOutcome"]').selectOption("disc");
  await form.locator("select").filter({ hasText: "+ ajouter un collègue du compte" }).selectOption(other.id);
  await expect(form.getByText(`${other.fn} ${other.ln}`)).toBeVisible();
  await form.locator('textarea[name="text"]').fill(`Appel modifié ${marker}`);
  await form.getByRole("button", { name: "Enregistrer" }).click();
  const edited = drawer.locator("li").filter({ hasText: `Appel modifié ${marker}` }).first();
  await expect(edited).toBeVisible();
  await expect(edited.getByText("Discussion")).toBeVisible();
  await expect(edited.getByRole("link", { name: `${other.fn} ${other.ln}` })).toBeVisible();

  // Visible chez le participant secondaire aussi (une seule interaction, N participants)
  await page.goto(`/contacts/${other.id}`);
  const blockOther = page.getByRole("dialog").locator("li").filter({ hasText: `Appel modifié ${marker}` }).first();
  await expect(blockOther).toBeVisible();
  await expect(blockOther.getByRole("link", { name: `${main.fn} ${main.ln}` })).toBeVisible();

  // Et dans le fil du compte
  await page.goto(`/comptes/${account.id}`);
  await expect(page.getByText(`Appel modifié ${marker}`).first()).toBeVisible();

  // Suppression (logique)
  await page.goto(`/contacts?c=${main.id}`);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("dialog").locator("li").filter({ hasText: `Appel modifié ${marker}` }).first().getByRole("button", { name: "Supprimer l'interaction" }).click();
  await expect(page.getByRole("dialog").getByText(`Appel modifié ${marker}`)).toHaveCount(0);
  await page.goto(`/contacts?c=${other.id}`);
  await expect(page.getByRole("dialog").locator("h3")).toContainText(other.ln);
  await expect(page.getByRole("dialog").getByText(marker)).toHaveCount(0);
});

test("signalement d'un numéro faux puis annulation (panneau)", async ({ page, request }) => {
  const rows = await contactsIndex(request);
  const c = rows.find((r) => r.te && r.em && !r.badTe)!;
  await page.goto(`/contacts?c=${c.id}`);
  const drawer = page.getByRole("dialog");
  await clickAction(page, drawer.getByTitle("Signaler un mauvais numéro"));
  await expect(drawer.getByTitle("Annuler le signalement")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("dialog").getByTitle("Annuler le signalement")).toBeVisible();
  await clickAction(page, page.getByRole("dialog").getByTitle("Annuler le signalement"));
  await expect(page.getByRole("dialog").getByTitle("Signaler un mauvais numéro")).toBeVisible();
});

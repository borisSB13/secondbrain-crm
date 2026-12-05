import { test, expect } from "@playwright/test";
import { accountWithContacts, contactsIndex } from "./helpers";
import type { Page, Locator } from "@playwright/test";

/** Clique et attend la fin de l'action serveur (POST) avant de continuer. */
async function clickAction(page: Page, loc: Locator) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), loc.click()]);
}

test("fiche contact : étoile key people (aller-retour)", async ({ page, request }) => {
  const { contacts } = await accountWithContacts(request, 2);
  const c = contacts[0];
  await page.goto(`/contacts/${c.id}`);
  const star = page.locator("h1 button[aria-pressed]");
  const before = (await star.getAttribute("aria-pressed")) === "true";
  await clickAction(page, star);
  await expect(star).toHaveAttribute("aria-pressed", String(!before));
  await page.reload();
  await expect(page.locator("h1 button[aria-pressed]")).toHaveAttribute("aria-pressed", String(!before));
  await clickAction(page, page.locator("h1 button[aria-pressed]"));
  await expect(page.locator("h1 button[aria-pressed]")).toHaveAttribute("aria-pressed", String(before));
});

test("interaction avec plusieurs participants : création, affichage chez chacun, modification, suppression", async ({ page, request }) => {
  const { account, contacts } = await accountWithContacts(request, 2);
  const [main, other] = contacts;
  const marker = `e2e-${Date.now()}`;

  await page.goto(`/contacts/${main.id}`);
  await page.getByRole("button", { name: "+ Interaction" }).click();
  const form = page.locator("form").filter({ has: page.locator('input[name="contactId"]') });
  await form.locator('select[name="type"]').selectOption("Call");
  await form.locator('select[name="callOutcome"]').selectOption("disc");
  await form.locator('textarea[name="text"]').fill(`Appel de test ${marker}`);
  await form.locator("select").filter({ hasText: "+ ajouter un collègue du compte" }).selectOption(other.id);
  await expect(form.getByText(`${other.fn} ${other.ln}`)).toBeVisible();
  await form.getByRole("button", { name: "Ajouter l'interaction" }).click();

  // Visible chez le contact principal, avec le participant secondaire
  await expect(page.getByText(`Appel de test ${marker}`)).toBeVisible();
  await expect(page.getByText(`avec ${other.fn} ${other.ln}`)).toBeVisible();

  // Visible chez le participant secondaire aussi (une seule interaction, N participants)
  await page.goto(`/contacts/${other.id}`);
  await expect(page.getByText(`Appel de test ${marker}`)).toBeVisible();
  await expect(page.getByText(`avec ${main.fn} ${main.ln}`)).toBeVisible();

  // Et dans la fiche compte
  await page.goto(`/comptes/${account.id}`);
  await expect(page.getByText(`Appel de test ${marker}`)).toBeVisible();

  // Modification
  await page.goto(`/contacts/${main.id}`);
  const block = page.locator("li").filter({ hasText: marker }).first();
  await block.getByRole("button", { name: "Modifier" }).click();
  const edit = page.locator("form").filter({ has: page.locator('input[name="contactId"]') });
  await edit.locator('textarea[name="text"]').fill(`Appel modifié ${marker}`);
  await edit.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText(`Appel modifié ${marker}`)).toBeVisible();

  // Suppression (logique)
  page.once("dialog", (d) => d.accept());
  await page.locator("li").filter({ hasText: `Appel modifié ${marker}` }).first().getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText(`Appel modifié ${marker}`)).toHaveCount(0);
  await page.goto(`/contacts/${other.id}`);
  await expect(page.getByText(marker)).toHaveCount(0);
});

test("signalement d'un numéro faux puis annulation", async ({ page, request }) => {
  const rows = await contactsIndex(request);
  const c = rows.find((r) => r.te && r.em)!;
  await page.goto(`/contacts/${c.id}`);
  const flag = page.getByTitle("Signaler un mauvais numéro").first();
  await clickAction(page, flag);
  await expect(page.getByTitle("Annuler le signalement").first()).toBeVisible();
  await page.reload();
  await expect(page.getByTitle("Annuler le signalement").first()).toBeVisible();
  await clickAction(page, page.getByTitle("Annuler le signalement").first());
  await expect(page.getByTitle("Signaler un mauvais numéro").first()).toBeVisible();
});

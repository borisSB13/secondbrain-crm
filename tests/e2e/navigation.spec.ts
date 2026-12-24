import { test, expect } from "@playwright/test";
import { accountsIndex, contactsIndex } from "./helpers";

test("la racine renvoie vers les comptes et la navigation s'affiche", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/comptes$/);
  await expect(page.getByRole("link", { name: "Contacts" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Comptes" })).toBeVisible();
  // Pipeline et Admin sont dans le menu du profil (bouton rond en haut à droite)
  await expect(page.getByRole("link", { name: "Pipeline" })).toBeHidden();
  await page.getByRole("button", { name: /^Menu de / }).click();
  await expect(page.getByRole("menuitem", { name: "Pipeline" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Admin" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Pipeline" }).click();
  await expect(page).toHaveURL(/\/pipeline$/);
});

test("mobile : Pipeline et Admin ne sont pas dans la barre, seulement dans le menu du profil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/comptes");
  await expect(page.getByRole("link", { name: "Chasse" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pipeline" })).toBeHidden();
  await expect(page.getByRole("link", { name: "Admin" })).toBeHidden();
  await page.getByRole("button", { name: /^Menu de / }).click();
  await expect(page.getByRole("menuitem", { name: "Admin" })).toBeVisible();
});

test("sélecteur « moi = » : le choix est conservé", async ({ page }) => {
  await page.goto("/");
  const sel = page.getByLabel("moi =");
  await sel.selectOption("PM");
  await page.waitForLoadState("networkidle");
  await page.goto("/comptes");
  await expect(page.getByLabel("moi =")).toHaveValue("PM");
  await page.getByLabel("moi =").selectOption("BL");
});

test("la liste des contacts affiche le compteur total et filtre par recherche", async ({ page, request }) => {
  const rows = await contactsIndex(request);
  await page.goto("/contacts");
  await expect(page.getByText(`${rows.length.toLocaleString("fr-FR")} / ${rows.length.toLocaleString("fr-FR")}`)).toBeVisible();
  const target = rows.find((r) => r.ln.length > 3 && /^[A-Za-z]+$/.test(r.ln))!;
  await page.getByPlaceholder("Rechercher").fill(target.ln);
  await expect(page.getByRole("button", { name: `Interactions de ${target.fn} ${target.ln}` }).first()).toBeVisible();
  const shown = await page.locator("h1").innerText();
  expect(shown).not.toContain(`${rows.length.toLocaleString("fr-FR")} / `);
});

test("la liste des comptes et la fiche compte", async ({ page, request }) => {
  const accounts = await accountsIndex(request);
  const acc = accounts.filter((a) => a.nc > 0).sort((a, b) => b.nc - a.nc)[0];
  await page.goto("/comptes");
  await expect(page.locator(".kpi.accent .val")).toHaveText(accounts.length.toLocaleString("fr-FR"));
  await expect(page.getByRole("button", { name: "Boris", exact: true })).toBeVisible();
  await page.goto(`/comptes/${acc.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(acc.n);
  await expect(page.getByText(`Contacts ${acc.nc}`)).toBeVisible();
});

test("le bandeau contact s'ouvre au clic sur un contact et se ferme avec Échap", async ({ page, request }) => {
  const rows = await contactsIndex(request);
  const target = rows.find((r) => r.ln.length > 3 && /^[A-Za-z]+$/.test(r.ln))!;
  await page.goto("/contacts");
  await page.getByPlaceholder("Rechercher").fill(target.ln);
  await page.getByRole("button", { name: `Interactions de ${target.fn} ${target.ln}` }).first().click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await expect(drawer.locator("h3")).toContainText(`${target.fn} ${target.ln}`);
  await expect(drawer.getByText("Nouvelle interaction")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`c=${target.id}`));
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(page).not.toHaveURL(/c=/);
});

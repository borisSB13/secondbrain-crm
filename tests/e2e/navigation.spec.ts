import { test, expect } from "@playwright/test";
import { accountsIndex, contactsIndex } from "./helpers";

test("le dashboard et la navigation s'affichent", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Contacts" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Comptes" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Bonjour");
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
  await expect(page.getByRole("link", { name: `${target.fn} ${target.ln}` }).first()).toBeVisible();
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

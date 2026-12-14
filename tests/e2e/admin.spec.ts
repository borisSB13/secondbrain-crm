import { test, expect } from "@playwright/test";
import * as XLSX from "xlsx";
import { contactsIndex } from "./helpers";

/** Admin : barre latérale, listes de valeurs, événements, doublons, Google Contacts, import Excel avec dédoublonnage puis annulation. */
test("l'admin ouvre l'import et la barre latérale mène aux onglets", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/import$/);
  await expect(page.getByRole("heading", { name: "Import de contacts" })).toBeVisible();
  await expect(page.getByText("Glissez-déposez un fichier Excel ou CSV ici")).toBeVisible();
  await page.getByRole("link", { name: /Statuts contacts/ }).click();
  await expect(page.getByRole("heading", { name: /Statuts contacts/ })).toBeVisible();
  await expect(page.getByLabel("Nom de Pas adressé")).toHaveValue("Pas adressé");
  await page.getByRole("link", { name: /Événements/ }).click();
  await expect(page.getByRole("heading", { name: "Événements" })).toBeVisible();
  await page.getByRole("link", { name: /Doublons & fusions/ }).click();
  await expect(page.getByRole("heading", { name: "Fusion de comptes" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fusion de contacts" })).toBeVisible();
  await page.getByRole("link", { name: /Google Contacts/ }).click();
  await expect(page.getByRole("heading", { name: /Synchro Google Contacts/ })).toBeVisible();
  await page.getByRole("link", { name: /Notion · Gmail · FullEnrich/ }).click();
  await expect(page.getByRole("heading", { name: /Notion/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /FullEnrich/ })).toBeVisible();
  await page.getByRole("link", { name: /Granola/ }).click();
  await expect(page.getByRole("button", { name: /Synchroniser maintenant/ })).toBeVisible();
});

test("ajout, renommage et suppression d'un canal d'approche", async ({ page }) => {
  const name = `E2E canal ${Date.now().toString(36)}`;
  await page.goto("/admin/listes/ap");
  await page.getByRole("textbox", { name: "Nouvelle valeur" }).fill(name);
  await page.getByRole("button", { name: "+ Ajouter" }).click();
  await expect(page.getByLabel(`Nom de ${name}`)).toBeVisible();
  await page.getByLabel(`Nom de ${name}`).fill(name + " bis");
  await page.getByLabel(`Nom de ${name}`).press("Enter");
  await expect(page.getByText(`nom d'origine : ${name}`)).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.locator("tr", { hasText: name }).getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByLabel(`Nom de ${name}`)).toHaveCount(0);
});

test("import Excel : mapping automatique, doublon détecté, import puis annulation", async ({ page, request }) => {
  const rows = await contactsIndex(request);
  const ex = rows.find((r) => r.em && r.fn && r.ln)!;
  const tag = Date.now().toString(36);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Prénom", "Nom", "Email", "Société", "Poste", "Pays"], [ex.fn, ex.ln, ex.em, ex.an, "DSI", "France"], ["Test", `Import${tag}`, `test.${tag}@nouveau-compte-${tag}.com`, `Compte E2E ${tag}`, "Head of Digital", "Lyon"]]), "Feuil1");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  await page.goto("/admin/import");
  await page.getByLabel("Fichier Excel ou CSV").setInputFiles({ name: `e2e-${tag}.xlsx`, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: buf });
  await expect(page.getByText("Mapping des colonnes")).toBeVisible();
  // Listes déroulantes cherchables : le champ affiche le libellé du champ CRM choisi.
  await expect(page.getByLabel("Champ CRM pour Email")).toHaveValue("Email");
  await expect(page.getByLabel("Champ CRM pour Société")).toHaveValue(/Compte/);
  await expect(page.getByLabel("Champ CRM pour Pays")).toHaveValue("Pays");
  // Recherche plein texte dans la liste : « lin » → LinkedIn
  await page.getByLabel("Champ CRM pour Poste").fill("lin");
  await expect(page.getByRole("option", { name: /LinkedIn/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Vérifier les doublons →" }).click();
  await expect(page.getByText("1 doublon détecté")).toBeVisible();
  const dupRow = page.locator("tr", { hasText: ex.em });
  await expect(dupRow.getByText("Doublon", { exact: true })).toBeVisible();
  await expect(dupRow.getByText("par email")).toBeVisible();
  const newRow = page.locator("tr", { hasText: `test.${tag}@nouveau-compte-${tag}.com` });
  await expect(newRow.getByText("Nouveau", { exact: true })).toBeVisible();
  await expect(newRow.getByText("nouveau compte")).toBeVisible();
  await expect(newRow.getByLabel("Pays")).toHaveValue("France");
  await expect(page.getByRole("button", { name: "Valider la sélection (1)" })).toBeVisible();
  await page.getByRole("button", { name: "Valider la sélection (1)" }).click();
  await expect(page.getByText("Import terminé")).toBeVisible();
  await expect(page.getByText(/1 contact créé · 0 existant complété · 1 nouveau compte/)).toBeVisible();
  const after = await contactsIndex(request);
  expect(after.some((r) => r.ln === `Import${tag}`)).toBe(true);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Annuler cet import" }).first().click();
  await expect(page.getByText("Glissez-déposez un fichier Excel ou CSV ici")).toBeVisible();
  await expect(page.getByText(/annulé le/).first()).toBeVisible();
  const undone = await contactsIndex(request);
  expect(undone.some((r) => r.ln === `Import${tag}`)).toBe(false);
});

test("admin › Notes Notion → CRM : page, compteurs et onglets", async ({ page }) => {
  await page.goto("/admin/notion");
  await expect(page.getByRole("heading", { name: "Notes Notion → notes de RDV" })).toBeVisible();
  await expect(page.getByText("À extraire", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Extraire les notes Notion/ })).toBeVisible();
  await page.getByRole("link", { name: /^Migrées/ }).click();
  await expect(page).toHaveURL(/vue=done/);
  await page.getByRole("link", { name: /^Ignorées/ }).click();
  await expect(page).toHaveURL(/vue=ignored/);
  await page.getByRole("link", { name: /Notes Notion → CRM/ }).click();
  await expect(page).toHaveURL(/\/admin\/notion$/);
});

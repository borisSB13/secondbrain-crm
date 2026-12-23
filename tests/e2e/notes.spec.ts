import { test, expect } from "@playwright/test";
import { accountWithContacts } from "./helpers";

/**
 * Notes de RDV dans le panneau contact : brouillon sauvegardé automatiquement, reprise après fermeture,
 * publication dans l'historique, modification, cases à cocher, suppression.
 */
test("note de RDV : brouillon auto, reprise, publication, modification et suppression", async ({ page, request }) => {
  const { contacts } = await accountWithContacts(request, 2);
  const [main, other] = contacts;
  const marker = `e2e-${Date.now()}`;

  // Ouvre le bandeau depuis la liste des contacts (lien /contacts/<id>), puis l'éditeur.
  await page.goto(`/contacts?c=${main.id}`);
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: new RegExp(main.ln) })).toBeVisible();
  // Plus de bloc dédié : le type « RDV » de « Nouvelle interaction » ouvre l'éditeur de compte rendu.
  // « RDV → Notion » ouvre la préparation de fiche Notion ; la note interne au CRM reste accessible depuis cette fenêtre
  await drawer.getByRole("button", { name: "RDV → Notion" }).click();
  await page.getByRole("dialog", { name: "Préparer un call ou un RDV" }).getByRole("button", { name: "rédiger une note dans le CRM" }).click();
  const editor = drawer.getByTestId("note-editor");
  await expect(editor).toBeVisible();
  await expect(drawer).toHaveClass(/wide/);
  // Pas de sélecteur de type : une note est toujours un RDV.
  await expect(editor.locator("select")).toHaveCount(0);

  // Brouillon : titre, participant (recherche dans les contacts du compte), corps WYSIWYG ; la sauvegarde automatique se déclenche sans clic.
  await editor.getByRole("textbox", { name: "Titre" }).fill(`Note ${marker}`);
  await editor.getByLabel("Ajouter un participant").fill(other.ln);
  await editor.getByRole("option", { name: new RegExp(`${other.fn} ${other.ln}`) }).click();
  await expect(editor.getByRole("button", { name: `Retirer ${other.fn} ${other.ln}` })).toBeVisible();
  const content = editor.getByLabel("Contenu de la note");
  await content.click();
  await editor.getByRole("button", { name: "Titre (H2)" }).click();
  await content.pressSequentially("Compte rendu");
  await content.press("Enter");
  await content.pressSequentially("Point ");
  await editor.getByRole("button", { name: "Gras" }).click();
  await content.pressSequentially("important");
  await editor.getByRole("button", { name: "Gras" }).click();
  await content.pressSequentially(` ${marker}`);
  await content.press("Enter");
  await editor.getByRole("button", { name: "Tâche" }).click();
  await content.pressSequentially("Envoyer la proposition");
  await content.press("Enter");
  await content.pressSequentially("One-pager");
  await content.getByRole("checkbox").nth(1).check();
  await expect(editor.getByTestId("note-save-state")).toHaveText(/Brouillon enregistré à \d{2}:\d{2}/, { timeout: 10_000 });

  // Retour à la fiche : le formulaire signale le brouillon en cours, et l'éditeur revient avec le contenu.
  await editor.getByRole("button", { name: "← Retour à la fiche" }).click();
  await drawer.getByRole("button", { name: "Brouillon de CR en cours · Reprendre" }).click();
  await expect(editor.getByRole("textbox", { name: "Titre" })).toHaveValue(`Note ${marker}`);
  await expect(editor.locator("h2", { hasText: "Compte rendu" })).toBeVisible();
  await expect(editor.locator("strong", { hasText: "important" })).toBeVisible();
  await expect(editor.getByLabel("Contenu de la note")).toContainText(`important ${marker}`);
  await expect(editor.getByRole("button", { name: `Retirer ${other.fn} ${other.ln}` })).toBeVisible();

  // Publication : la note apparaît dans l'historique, repliée, avec le participant.
  await editor.getByRole("button", { name: "Enregistrer la note" }).click();
  await expect(editor).toBeHidden();
  const item = drawer.getByTestId("note-item").filter({ hasText: `Note ${marker}` });
  await expect(item).toBeVisible();
  await expect(item.getByText("Note de RDV")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Brouillon de CR en cours · Reprendre" })).toHaveCount(0);
  await expect(drawer.getByRole("button", { name: "RDV → Notion" })).toBeVisible();
  // Lecture en pop-up (les comptes rendus sont longs) : titres, gras, cases à cocher modifiables.
  await item.getByRole("button", { name: /Ouvrir la note/ }).click();
  const modal = page.locator(".modal.notemodal");
  await expect(modal).toBeVisible();
  await expect(modal.getByRole("heading", { name: "Compte rendu" })).toBeVisible();
  await expect(modal.locator("strong", { hasText: "important" })).toBeVisible();
  const boxes = modal.getByRole("checkbox");
  await expect(boxes).toHaveCount(2);
  await expect(boxes.nth(1)).toBeChecked();
  await boxes.nth(0).check();
  await expect(boxes.nth(0)).toBeChecked({ timeout: 10_000 });

  // Modification depuis la pop-up : l'éditeur rouvre la note, l'enregistrement met à jour le titre.
  await modal.getByRole("button", { name: "Modifier", exact: true }).click();
  await expect(modal).toBeHidden();
  await expect(editor.getByRole("textbox", { name: "Titre" })).toHaveValue(`Note ${marker}`);
  await editor.getByRole("textbox", { name: "Titre" }).fill(`Note modifiée ${marker}`);
  await expect(editor.getByTestId("note-save-state")).toHaveText(/Brouillon enregistré/, { timeout: 10_000 });
  await editor.getByRole("button", { name: "Enregistrer la note" }).click();
  await expect(drawer.getByTestId("note-item").filter({ hasText: `Note modifiée ${marker}` })).toBeVisible();

  // Visible aussi chez le participant secondaire (l'ancienne URL /contacts/<id> ouvre le panneau sur la page du compte), puis suppression (logique).
  await page.goto(`/contacts/${other.id}`);
  await expect(page).toHaveURL(new RegExp(`/comptes/.*[?&]c=${other.id}`));
  await expect(drawer.getByText(`Note modifiée ${marker}`)).toBeVisible();
  await page.goto(`/contacts?c=${main.id}`);
  page.once("dialog", (d) => d.accept());
  await drawer.getByTestId("note-item").filter({ hasText: `Note modifiée ${marker}` }).getByRole("button", { name: "Supprimer la note" }).click();
  await expect(drawer.getByText(`Note modifiée ${marker}`)).toBeHidden();
});

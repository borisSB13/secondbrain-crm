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
  await drawer.getByRole("button", { name: "Nouvelle note →" }).click();
  const editor = drawer.getByTestId("note-editor");
  await expect(editor).toBeVisible();
  await expect(drawer).toHaveClass(/wide/);
  // Pas de sélecteur de type : une note est toujours un RDV.
  await expect(editor.locator("select")).toHaveCount(0);

  // Brouillon : titre, participant, corps ; la sauvegarde automatique se déclenche sans clic.
  await editor.getByLabel("Titre").fill(`Note ${marker}`);
  await editor.getByRole("button", { name: new RegExp(`${other.fn} ${other.ln}`) }).click();
  await editor.getByLabel("Contenu de la note").fill(`## Compte rendu\n- Point **important** ${marker}\n\n## Prochaines étapes\n- [ ] Envoyer la proposition\n- [x] One-pager`);
  await expect(editor.getByTestId("note-save-state")).toHaveText(/Brouillon enregistré à \d{2}:\d{2}/, { timeout: 10_000 });

  // Retour à la fiche : le bandeau propose de reprendre le brouillon, et l'éditeur revient avec le contenu.
  await editor.getByRole("button", { name: "← Retour à la fiche" }).click();
  await drawer.getByRole("button", { name: "Reprendre le brouillon →" }).click();
  await expect(editor.getByLabel("Titre")).toHaveValue(`Note ${marker}`);
  await expect(editor.getByLabel("Contenu de la note")).toHaveValue(new RegExp(`important\\*\\* ${marker}`));
  await expect(editor.getByRole("button", { name: new RegExp(`${other.fn} ${other.ln}`) })).toHaveAttribute("aria-pressed", "true");

  // Publication : la note apparaît dans l'historique, repliée, avec le participant.
  await editor.getByRole("button", { name: "Enregistrer la note" }).click();
  await expect(editor).toBeHidden();
  const item = drawer.getByTestId("note-item").filter({ hasText: `Note ${marker}` });
  await expect(item).toBeVisible();
  await expect(item.getByText("Note de RDV")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Nouvelle note →" })).toBeVisible();
  await item.getByRole("button", { name: /Déplier/ }).click();
  await expect(item.getByRole("heading", { name: "Compte rendu" })).toBeVisible();
  await expect(item.locator("strong", { hasText: "important" })).toBeVisible();
  const boxes = item.getByRole("checkbox");
  await expect(boxes).toHaveCount(2);
  await expect(boxes.nth(1)).toBeChecked();
  await boxes.nth(0).check();
  await expect(boxes.nth(0)).toBeChecked({ timeout: 10_000 });

  // Modification depuis l'historique : l'éditeur rouvre la note, l'enregistrement met à jour le titre.
  await item.getByRole("button", { name: "Modifier", exact: true }).click();
  await expect(editor.getByLabel("Titre")).toHaveValue(`Note ${marker}`);
  await editor.getByLabel("Titre").fill(`Note modifiée ${marker}`);
  await expect(editor.getByTestId("note-save-state")).toHaveText(/Brouillon enregistré/, { timeout: 10_000 });
  await editor.getByRole("button", { name: "Enregistrer la note" }).click();
  await expect(drawer.getByTestId("note-item").filter({ hasText: `Note modifiée ${marker}` })).toBeVisible();

  // Visible aussi chez le participant secondaire, puis suppression (logique).
  await page.goto(`/contacts/${other.id}`);
  await expect(page.getByText(`Note modifiée ${marker}`)).toBeVisible();
  await page.goto(`/contacts?c=${main.id}`);
  page.once("dialog", (d) => d.accept());
  await drawer.getByTestId("note-item").filter({ hasText: `Note modifiée ${marker}` }).getByRole("button", { name: "Supprimer la note" }).click();
  await expect(drawer.getByText(`Note modifiée ${marker}`)).toBeHidden();
});

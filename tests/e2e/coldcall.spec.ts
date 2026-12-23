import { createHash } from "node:crypto";
import { test, expect, type Page, type Locator } from "@playwright/test";
import { contactsIndex } from "./helpers";

async function clickAction(page: Page, loc: Locator) {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), loc.click()]);
}

test("cold call : ajout depuis la liste des contacts, date de rappel, session avec résultat, retrait", async ({ page, request }) => {
  const rows = await contactsIndex(request);
  // un contact avec numéro, hors de ma liste (BL), au statut « Pas adressé » si possible
  const c = rows.find((r) => r.te && !r.cl.includes("BL") && !r.badTe && r.ln.length > 2) ?? rows.find((r) => r.te && !r.cl.includes("BL"))!;
  const name = `${c.fn} ${c.ln}`;

  // 1. ☎ dans la liste des contacts → ajouté à ma liste
  await page.goto("/contacts");
  await page.getByLabel("moi =").selectOption("BL");
  await page.getByPlaceholder("Rechercher").fill(c.ln);
  const row = page.getByRole("row").filter({ has: page.getByRole("button", { name: `Interactions de ${name}`, exact: true }) }).first();
  const phone = row.getByRole("button", { name: "À appeler" }).first();
  await expect(phone).toHaveAttribute("aria-pressed", "false");
  await clickAction(page, phone);
  await expect(phone).toHaveAttribute("aria-pressed", "true");

  // 2. présent dans Cold Call, sans date → groupe « À appeler » ; on fixe une date passée → « En retard »
  await page.goto("/cold-call?liste=BL");
  const tr = page.locator("tr").filter({ has: page.getByRole("link", { name, exact: true }) });
  await expect(tr).toBeVisible();
  await expect(tr.getByText("Choisir une date")).toBeVisible();
  // « Choisir une date » ouvre le calendrier et un champ de saisie manuelle.
  await tr.getByRole("button", { name: "Date de rappel" }).click();
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), tr.getByLabel("Date de rappel").fill("2026-01-05")]);
  await expect(page.locator("tr").filter({ has: page.getByRole("link", { name, exact: true }) }).getByText("En retard · 05/01/2026")).toBeVisible();

  // 3. COLD CALL PARTY : le contact est dans la session ; on logge « Messagerie / pas de réponse » via la touche 1
  await page.getByRole("button", { name: /COLD CALL PARTY/ }).click();
  const dlg = page.getByRole("dialog", { name: "Cold call party" });
  await expect(dlg).toBeVisible();
  // on avance jusqu'à notre contact (bouton Passer) — il est dans les premiers car en retard
  for (let i = 0; i < 100 && !(await dlg.getByText(name, { exact: true }).first().isVisible().catch(() => false)); i++) await dlg.getByRole("button", { name: "Passer ⏭" }).click();
  await expect(dlg.getByText(name, { exact: true }).first()).toBeVisible();
  await dlg.getByLabel("Note d'appel").fill("test e2e messagerie");
  await dlg.getByLabel("Note d'appel").blur();
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.ok()), page.keyboard.press("1")]);
  await expect(dlg.getByText(/1 appel/)).toBeVisible();
  await dlg.getByRole("button", { name: "Terminer" }).click();

  // 4. l'interaction Call est dans l'historique du contact ; il reste dans la liste (pas de délai automatique)
  await page.goto(`/contacts?c=${c.id}`);
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("Messagerie / pas de réponse · test e2e messagerie")).toBeVisible();
  await expect(drawer.getByRole("button", { name: "À appeler" })).toHaveAttribute("aria-pressed", "true");

  // 5. nettoyage : retrait de la liste + suppression de l'interaction de test
  page.once("dialog", (d) => d.accept());
  await clickAction(page, drawer.locator("li").filter({ hasText: "test e2e messagerie" }).first().getByRole("button", { name: "Supprimer" }));
  await clickAction(page, drawer.getByRole("button", { name: "À appeler" }));
  await expect(drawer.getByRole("button", { name: "À appeler" })).toHaveAttribute("aria-pressed", "false");
});

test("cold call : liste de l'autre utilisateur et vue Chasse", async ({ page }) => {
  await page.goto("/cold-call?liste=PM");
  await expect(page.locator(".ownbtn.on")).toContainText("Paul");
  await expect(page.getByRole("button", { name: /COLD CALL PARTY/ })).toBeDisabled();
  await page.getByRole("link", { name: /Chasse/ }).last().click();
  await expect(page).toHaveURL(/vue=chasse/);
  await expect(page.locator(".cccard.on")).toContainText("Chasse");
});

test("cold call sur mobile : un poster au hasard puis « Lancer la session »", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/cold-call?liste=BL");
  const btn = page.getByRole("button", { name: /COLD CALL PARTY/ });
  test.skip(await btn.isDisabled(), "liste d'appels vide");
  await btn.click();
  const dlg = page.getByRole("dialog", { name: "Cold call party" });
  const img = dlg.getByRole("img", { name: "COLD CALL PARTY !" });
  await expect(img).toBeVisible();
  expect(await img.getAttribute("src")).toMatch(/^\/party\/[1-5]\.jpg$/);
  await expect(dlg.getByRole("button", { name: /Lancer la session/ })).toBeVisible();
  // les touches 1 à 7 ne loggent rien sur l'écran d'intro
  await page.keyboard.press("1");
  await expect(img).toBeVisible();
  await dlg.getByRole("button", { name: /Lancer la session/ }).click();
  await expect(img).toBeHidden();
  await expect(dlg.getByLabel("Note d'appel")).toBeVisible();
  await dlg.getByRole("button", { name: "Terminer" }).click();
  await expect(dlg).toBeHidden();
});

test("app light (mobile) : /app → Chasse cold call avec onglets bas, fiche contact en panneau, Events, sortie", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto("/app");
  await expect(page).toHaveURL(/\/app\/chasse$/);
  const tabs = page.locator("nav.lighttabs a");
  await expect(tabs).toHaveCount(2);
  await expect(tabs.nth(0)).toContainText("Chasse");
  await expect(tabs.nth(1)).toContainText("Events");
  expect((await ctx.cookies()).some((c) => c.name === "sb_light")).toBe(true);
  await expect(page.locator(".navtab")).toHaveCount(0); // pas la navigation complète
  await expect(page.getByRole("link", { name: "CRM complet" })).toBeVisible();

  // le nom d'un contact ouvre la fiche en panneau, sans quitter la page
  const name = page.locator(".cctable tr.r a[href^='/contacts/']").first();
  if (await name.count()) {
    await name.click();
    await expect(page).toHaveURL(/\/app\/chasse\?c=/);
    await expect(page.getByText("Nouvelle interaction", { exact: true })).toBeVisible();
  }

  // Events garde la coque light
  await page.goto("/events");
  await expect(page.locator("nav.lighttabs a").nth(1)).toHaveClass(/on/);

  // sortie → CRM complet, cookie effacé
  await page.goto("/app/quitter");
  await expect(page).toHaveURL(/\/comptes$/);
  expect((await ctx.cookies()).some((c) => c.name === "sb_light")).toBe(false);
  await expect(page.locator("nav.lighttabs")).toHaveCount(0);
  await ctx.close();
});

test("app Android : passage de session (jeton à usage unique) et CSP du WebView", async ({ browser, request }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 14; wv) SecondBrainApp" });
  const page = await ctx.newPage();
  // sans empreinte fournie par l'app : pas de jeton
  await page.goto("/app/handoff");
  await expect(page.getByRole("heading", { name: "Page réservée à l’application" })).toBeVisible();
  const verifier = "v".repeat(43); const challenge = createHash("sha256").update(verifier).digest("base64url");
  await page.goto(`/app/handoff?c=${challenge}`);
  await expect(page.getByRole("link", { name: "Ouvrir SecondBrain" })).toBeVisible();
  const href = (await page.getByRole("link", { name: "Ouvrir SecondBrain" }).getAttribute("href")) ?? "";
  expect(href.startsWith("io.sbrain.crm://auth?t=")).toBe(true);
  const t = decodeURIComponent(href.split("t=")[1]);
  // le WebView de l'app a une CSP sans nonce (pont Capacitor en script inline)
  const res = await page.request.get("/app/chasse");
  expect(res.headers()["content-security-policy"]).toContain("script-src 'self' 'unsafe-inline'");
  // échange du jeton : cookie de session + redirection vers Chasse ; une seule fois, et seulement avec le bon vérificateur
  const wrong = await request.get(`/api/handoff?t=${encodeURIComponent(t)}&v=${"w".repeat(43)}`, { maxRedirects: 0 });
  expect(wrong.status()).toBe(400); // jeton consommé par la tentative : on en recrée un
  await page.goto(`/app/handoff?c=${challenge}`);
  const t2 = decodeURIComponent(((await page.getByRole("link", { name: "Ouvrir SecondBrain" }).getAttribute("href")) ?? "").split("t=")[1]);
  const first = await request.get(`/api/handoff?t=${encodeURIComponent(t2)}&v=${verifier}`, { maxRedirects: 0 });
  expect(first.status()).toBe(307);
  expect(first.headers()["location"]).toBe("/app/chasse");
  expect(first.headers()["set-cookie"]).toContain("authjs.session-token=");
  const again = await request.get(`/api/handoff?t=${encodeURIComponent(t2)}&v=${verifier}`, { maxRedirects: 0 });
  expect(again.status()).toBe(400);
  // un navigateur ordinaire garde la CSP à nonce
  const normal = await request.get("/app/chasse");
  expect(normal.headers()["content-security-policy"]).toContain("'strict-dynamic'");
  await ctx.close();
});

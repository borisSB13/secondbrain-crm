import "server-only";

/**
 * Correspondance code utilisateur → email, pour une base vide (premier déploiement, avant l'import) :
 * SBCRM_USERS="BL=<email>,PM=<email>". Ensuite, la table `users` fait foi.
 */
export function userEmailsFromEnv(): Record<string, string> {
  return Object.fromEntries((process.env.SBCRM_USERS ?? "").split(",").map((p) => p.trim()).filter(Boolean).map((p) => { const [code, email] = p.split("="); return [code.trim().toUpperCase(), (email ?? "").trim().toLowerCase()]; }).filter(([c, e]) => c && e));
}

export function codeForEmail(email: string): string | null {
  const e = email.toLowerCase();
  for (const [code, mail] of Object.entries(userEmailsFromEnv())) if (mail === e) return code;
  return null;
}

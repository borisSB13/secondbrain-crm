/**
 * Moteur Outreach : un passage par minute dans le processus Next (l'App Service tourne sur une instance avec
 * Always On). Désactivable avec OUTREACH_TICK=0 ; un passage se force aussi via /api/outreach/tick ou le bouton
 * « Lancer un passage » dans Envois planifiés.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.OUTREACH_TICK === "0" || process.env.NODE_ENV === "test") return;
  const g = globalThis as unknown as { __outreachTimer?: NodeJS.Timeout };
  if (g.__outreachTimer) return;
  const { outreachTick } = await import("@/lib/outreach/engine");
  const run = () => outreachTick().catch((e) => console.error("[outreach] passage en échec :", (e as Error).message));
  g.__outreachTimer = setInterval(run, 60_000);
  g.__outreachTimer.unref?.();
  setTimeout(run, 15_000).unref?.();
}

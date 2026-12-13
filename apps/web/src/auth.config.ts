import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

/** Scopes Google (brief §7.1) : identité + Gmail lecture + Sheets + Contacts. */
export const GOOGLE_SCOPES = [
  "openid", "email", "profile",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/contacts",
].join(" ");

export const ALLOWED_DOMAIN = (process.env.ALLOWED_EMAIL_DOMAIN ?? "sbrain.io").trim().toLowerCase();

/**
 * Accès ouvert (AUTH_OPEN_ACCESS=1) : aucune authentification, l'app est accessible à quiconque a l'URL,
 * « moi » vient du sélecteur de l'en-tête. Dépannage uniquement : ne s'active que si la variable GitHub
 * AUTH_OPEN_ACCESS vaut 1 (voir deploy.yml) ; par défaut l'app est fermée (connexion Google obligatoire).
 */
export function openAccess(): boolean {
  return (process.env.AUTH_OPEN_ACCESS ?? "").trim() === "1";
}

/**
 * Mode sans authentification : accès ouvert (ci-dessus) ou dev local / tests e2e (AUTH_DEV_BYPASS=1 et, en plus,
 * requête adressée à localhost / 127.0.0.1, impossible sur une adresse publique même si la variable fuit en prod).
 */
export function authBypass(host: string | null | undefined): boolean {
  if (openAccess()) return true;
  return Boolean((process.env.AUTH_DEV_BYPASS ?? "").trim()) && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host ?? "");
}

/**
 * Configuration Auth.js partagée entre `proxy.ts` (vérification de session, sans base de données)
 * et `auth.ts` (connexion, avec base de données). Session en JWT : pas de table de sessions.
 */
export const authConfig: NextAuthConfig = {
  trustHost: true,
  session: { strategy: "jwt", maxAge: 30 * 24 * 3600 },
  pages: { signIn: "/connexion", error: "/connexion" },
  providers: [
    Google({ authorization: { params: { scope: GOOGLE_SCOPES, access_type: "offline", prompt: "consent", hd: ALLOWED_DOMAIN } } }),
  ],
  callbacks: {
    authorized: ({ auth }) => Boolean(auth?.user),
    session: ({ session, token }) => {
      session.user.code = (token.code as string) ?? "";
      return session;
    },
  },
};

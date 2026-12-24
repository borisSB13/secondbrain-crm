import NextAuth from "next-auth";
import { authConfig, ALLOWED_DOMAIN } from "./auth.config";
import { getDb } from "@sbcrm/db";
import { encryptSecret } from "./lib/crypto";
import { codeForEmail } from "./lib/users";

declare module "next-auth" {
  interface Session { user: { code: string; name?: string | null; email?: string | null; image?: string | null } }
}

/**
 * Authentification Google restreinte aux comptes @sbrain.io présents dans `users` (brief §8).
 * À la connexion, le refresh token Google est chiffré et stocké pour les jobs (Gmail, Sheets, Contacts).
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ account, profile }) {
      const email = (profile?.email ?? "").toLowerCase();
      if (!email || profile?.email_verified === false) return "/connexion?error=AccessDenied";
      // Domaine du compte Google Workspace (claim `hd`) ET domaine de l'email : un compte gmail.com portant un alias ne passe pas.
      const hd = String((profile as { hd?: string } | undefined)?.hd ?? "").toLowerCase();
      if (!email.endsWith("@" + ALLOWED_DOMAIN) || hd !== ALLOWED_DOMAIN) return "/connexion?error=Domain";
      const db = getDb();
      let user = await db.user.findFirst({ where: { email } });
      if (!user) {
        // Base vide (avant l'import) : correspondance par SBCRM_USERS, même id que l'import (user_<code>).
        // Une fois la table remplie, un email inconnu est refusé (la variable ne peut plus réaffecter un code existant).
        const code = codeForEmail(email);
        if (!code || (await db.user.count()) > 0) return "/connexion?error=Unknown";
        user = await db.user.upsert({ where: { code }, create: { id: `user_${code.toLowerCase()}`, code, name: profile?.name?.split(" ")[0] ?? code, email }, update: { email } });
      }
      const data: { lastLoginAt: Date; googleRefreshTokenEnc?: string; googleScope?: string; googleConnectedAt?: Date } = { lastLoginAt: new Date() };
      if (account?.refresh_token) { data.googleRefreshTokenEnc = encryptSecret(account.refresh_token); data.googleScope = account.scope ?? ""; data.googleConnectedAt = new Date(); }
      await db.user.update({ where: { id: user.id }, data });
      return true;
    },
    async jwt({ token, profile, trigger }) {
      // L'utilisateur est relu en base à la connexion puis toutes les 15 min : un compte retiré de `users`
      // (ou dont l'email change) perd l'accès rapidement, sans attendre l'expiration du jeton (30 j).
      const chk = typeof token.chk === "number" ? token.chk : 0;
      if (trigger === "signIn" || !token.code || Date.now() - chk > 15 * 60 * 1000) {
        const email = (profile?.email ?? token.email ?? "").toLowerCase();
        const u = email ? await getDb().user.findFirst({ where: { email }, select: { code: true } }) : null;
        if (!u) return null; // session invalidée
        token.code = u.code; token.chk = Date.now();
        if (typeof (profile as { picture?: string } | undefined)?.picture === "string") token.picture = (profile as { picture?: string }).picture;
      }
      return token;
    },
  },
});

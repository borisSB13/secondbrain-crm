import { getDb } from "@/lib/db";
import { notionReadAvailable } from "@/lib/notion/pages";
import { Prisma } from "@sbcrm/db";
import { feCredits, feEnabled } from "@/lib/fullenrich";
import { gmailSettings } from "@/lib/admin/gmail";
import { getMe } from "@/lib/me";
import GmailSync from "./GmailSync";

export const dynamic = "force-dynamic";
const dt = (d: Date | string | null | undefined) => (d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "jamais");

/** Admin › Notion · Gmail · FullEnrich : état des trois intégrations sur un seul onglet. */
export default async function IntegrationsPage() {
  const db = getDb();
  const [linked, none, cached, errs, gmailStats, feStats, feAll, lastGmail] = await Promise.all([
    db.account.count({ where: { deletedAt: null, NOT: { notionPages: { equals: [] } } } }),
    db.account.count({ where: { deletedAt: null, notionNone: true } }),
    db.account.count({ where: { deletedAt: null, notionNotesCache: { not: Prisma.DbNull } } }),
    db.account.findMany({ where: { deletedAt: null, notionNotesCache: { path: ["err"], not: Prisma.DbNull } }, select: { id: true, name: true, notionNotesCache: true }, take: 20 }).catch(() => []),
    db.$queryRaw<{ n: number; threads: number }[]>`SELECT count(*)::int AS n, coalesce(sum((SELECT count(*) FROM jsonb_object_keys(gmail_meta))),0)::int AS threads FROM contacts WHERE deleted_at IS NULL AND gmail_meta IS NOT NULL AND gmail_meta <> '{}'::jsonb`,
    db.$queryRaw<{ st: string; n: number }[]>`SELECT v->>'st' AS st, count(*)::int AS n FROM contacts, jsonb_each(coalesce(enrich_meta,'{}'::jsonb)) AS e(k, v) WHERE deleted_at IS NULL GROUP BY 1`,
    db.contact.count({ where: { deletedAt: null, enrichMeta: { not: Prisma.DbNull } } }),
    db.$queryRaw<{ last: string | null }[]>`SELECT max(v->>'dt') AS last FROM contacts, jsonb_each(coalesce(gmail_meta,'{}'::jsonb)) AS g(k, v) WHERE deleted_at IS NULL`,
  ]);
  const [users, gm, me] = await Promise.all([db.user.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true, googleScope: true, googleConnectedAt: true, googleRefreshTokenEnc: true } }), gmailSettings(), getMe()]);
  const gmailUsers = users.map((u) => ({ ...u, gmail: !!u.googleRefreshTokenEnc && u.googleScope.includes("gmail.readonly"), last: gm.last?.[u.code], report: gm.report?.[u.code] }));
  const credits = await feCredits();
  const fe = { key: feEnabled(), credits, found: feStats.find((s) => s.st === "found")?.n ?? 0, none: feStats.filter((s) => s.st === "none" || s.st === "badrepeat").reduce((a, s) => a + s.n, 0), pending: feStats.find((s) => s.st === "pending")?.n ?? 0, err: feStats.find((s) => s.st === "err")?.n ?? 0 };
  const notionOk = notionReadAvailable();
  const Pill = ({ ok, on, off }: { ok: boolean; on: string; off: string }) => <span className={`pill ${ok ? "pill-ok" : "pill-warn"}`}>{ok ? on : off}</span>;
  return (
    <div className="flex flex-col gap-4">
      <section className="card">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-[var(--navy)]"><span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[var(--navy)] text-xs font-bold text-white">N</span>Notion <Pill ok={notionOk} on="jeton configuré" off="NOTION_TOKEN manquant" /></h1>
        <div className="kpis mt-3">
          <div className="kpi accent"><div className="lab">Connecteur</div><div className="val text-base">{notionOk ? "Lecture activée" : "Non configuré"}</div><div className="det">{notionOk ? "API Notion avec le jeton d'intégration (Key Vault)" : "ajoute NOTION_TOKEN dans la configuration de l'app"}</div></div>
          <div className="kpi"><div className="lab">Comptes liés à une fiche Notion</div><div className="val">{linked}</div><div className="det">{none} sans fiche trouvée</div></div>
          <div className="kpi"><div className="lab">Notes en cache</div><div className="val">{cached}</div><div className="det">comptes avec cache de notes</div></div>
          <div className="kpi"><div className="lab">Erreurs récentes</div><div className="val" style={{ color: errs.length ? "var(--red)" : "var(--green-dark)" }}>{errs.length}</div><div className="det">{errs.length ? String((errs[0].notionNotesCache as { err?: string })?.err ?? "") : "aucune"}</div></div>
        </div>
        {errs.length ? <table className="w-full text-[12.5px]"><thead><tr><th>Compte</th><th>Erreur</th></tr></thead><tbody>{errs.map((a) => <tr key={a.id}><td>{a.name}</td><td className="muted">{String((a.notionNotesCache as { err?: string })?.err ?? "")}</td></tr>)}</tbody></table> : null}
        <div className="muted mt-2 text-xs">Les notes Notion se lisent depuis la fiche de chaque compte (panneau « Notes Notion ») et alimentent les synthèses IA. La création de notes depuis le CRM (réunions Granola, « Créer la fiche ») arrive avec l'accès en écriture Notion.</div>
      </section>
      <section className="card">
        <h2 className="flex items-center gap-2 font-semibold text-[var(--navy)]">✉ Gmail <Pill ok={gmailUsers.some((u) => u.gmail)} on={`${gmailUsers.filter((u) => u.gmail).length} compte(s) connecté(s)`} off="aucun compte connecté" /></h2>
        <div className="kpis mt-3">
          {gmailUsers.map((u, i) => <div key={u.code} className={`kpi ${i === 0 ? "accent" : ""}`}><div className="lab">{u.name}</div><div className="val text-base">{u.gmail ? "Scan actif" : u.googleConnectedAt ? "Sans accès Gmail" : "Non connecté"}</div><div className="det" style={u.report?.error ? { color: "var(--red)" } : undefined}>{u.report?.error ? u.report.error : u.last ? `dernier scan ${dt(u.last)}${u.report ? ` · ${u.report.matched} fil${u.report.matched > 1 ? "s" : ""} rattaché${u.report.matched > 1 ? "s" : ""}` : ""}` : u.gmail ? "pas encore scanné (au prochain passage)" : "se connecter avec Google depuis Mon profil en acceptant « Gmail (lecture) »"}</div></div>)}
          <div className="kpi"><div className="lab">Contacts avec échanges</div><div className="val">{gmailStats[0]?.n ?? 0}</div><div className="det">{gmailStats[0]?.threads ?? 0} fils (scan + import de l'ancienne app)</div></div>
          <div className="kpi"><div className="lab">Dernier échange connu</div><div className="val text-base">{lastGmail[0]?.last ? new Date(lastGmail[0].last).toLocaleDateString("fr-FR") : "—"}</div><div className="det">scan automatique toutes les 15 min à l'usage</div></div>
        </div>
        <GmailSync connected={gmailUsers.some((u) => u.code === me && u.gmail)} />
        <div className="muted mt-2 text-xs">Le scan lit les fils de la boîte de chaque personne avec son jeton Google (accès « Gmail (lecture) » accordé à la connexion) et les rattache aux contacts dont l'adresse email figure dans les en-têtes : sujet, date, sens, nombre de messages ; jamais le corps des emails. Premier passage sur 90 jours, puis les nouveautés depuis le dernier scan. Les échanges comptent dans le dernier contact des fiches.</div>
      </section>
      <section className="card">
        <h2 className="flex items-center gap-2 font-semibold text-[var(--navy)]">✦ FullEnrich <Pill ok={fe.key} on="clé API configurée" off="FULLENRICH_API_KEY manquante" /></h2>
        <div className="kpis mt-3">
          <div className="kpi accent"><div className="lab">Crédits restants</div><div className="val">{"balance" in fe.credits ? fe.credits.balance.toLocaleString("fr-FR") : "—"}</div><div className="det">{"balance" in fe.credits ? "lus à l'instant sur la clé d'équipe · 1 crédit par email, 10 par mobile" : fe.key ? `lecture impossible : ${fe.credits.error}` : "clé d'équipe à ajouter dans la configuration de l'app (Key Vault)"}</div></div>
          <div className="kpi"><div className="lab">Trouvés</div><div className="val" style={{ color: "var(--green-dark)" }}>{fe.found}</div><div className="det">emails et numéros</div></div>
          <div className="kpi"><div className="lab">Sans résultat</div><div className="val">{fe.none}</div><div className="det">étincelles bloquées en rouge</div></div>
          <div className="kpi"><div className="lab">En cours</div><div className="val">{fe.pending}</div><div className="det">{fe.err} erreur{fe.err > 1 ? "s" : ""} · {feAll} contacts avec recherche</div></div>
        </div>
        <div className="muted text-xs">Les recherches se lancent avec l'étincelle ✦ à côté des champs Email et Téléphone du panneau contact : FullEnrich cherche à partir du prénom, du nom, du domaine email du compte et du profil LinkedIn ; le résultat (email pro le plus probable, mobile le plus probable) arrive en quelques dizaines de secondes et remplit le champ s'il est vide. Coût : ≈ 1 crédit par email trouvé, ≈ 10 par mobile, rien sans résultat. Un email signalé faux bloque la recherche pour ne pas repayer de crédits.</div>
      </section>
    </div>
  );
}

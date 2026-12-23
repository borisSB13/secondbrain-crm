import { NextResponse } from "next/server";
import { writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { apiUser, unauthorized } from "@/lib/me";
import { getDb } from "@/lib/db";
import { userEmailsFromEnv } from "@/lib/users";
import { runImport, ImportMismatch } from "../../../../../../../scripts/import-export";

export const dynamic = "force-dynamic";
export const maxDuration = 600;

/** Admin › Import : charge un export JSON de l'ancienne app (même moteur que `npm run import`). */
export async function POST(req: Request) {
  if (!(await apiUser())) return unauthorized();
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File) || !file.name.endsWith(".json")) return NextResponse.json({ ok: false, error: "Fichier .json attendu" }, { status: 400 });
  const dryRun = fd.get("dryRun") === "1";
  // Échantillon : N comptes × M contacts (test d'import) ; vide = tout l'export.
  const sa = Number(fd.get("sampleAccounts") ?? ""), sc = Number(fd.get("sampleContacts") ?? "");
  const sample = fd.get("sample") === "1" && sa >= 1 && sc >= 1 ? { accounts: Math.floor(sa), contacts: Math.floor(sc) } : null;
  // Emails des utilisateurs : ceux déjà en base (connexion ou import précédent), complétés par SBCRM_USERS.
  const userEmails = userEmailsFromEnv();
  for (const u of await getDb().user.findMany({ select: { code: true, email: true } })) if (u.email) userEmails[u.code] = u.email;
  const tmp = path.join(tmpdir(), `sbcrm-import-${Date.now()}-${randomBytes(6).toString("hex")}.json`);
  const log: string[] = [];
  try {
    await writeFile(tmp, Buffer.from(await file.arrayBuffer()));
    const report = await runImport(tmp, { userEmails, dryRun, archive: !dryRun, sample, log: (s) => log.push(s) });
    return NextResponse.json({ ok: true, report, log });
  } catch (e) {
    if (e instanceof ImportMismatch) return NextResponse.json({ ok: false, error: "Écarts de comptage : import annulé", report: e.report, log }, { status: 409 });
    console.error("[import]", (e as Error).message);
    return NextResponse.json({ ok: false, error: "Import interrompu : voir le journal du serveur", log }, { status: 500 });
  } finally {
    await unlink(tmp).catch(() => undefined);
  }
}

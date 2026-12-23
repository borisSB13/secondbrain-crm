import { notFound } from "next/navigation";
import { Prisma } from "@sbcrm/db";
import { getDb } from "@/lib/db";
import { getMe } from "@/lib/me";
import ValueListAdmin from "./ValueListAdmin";

export const dynamic = "force-dynamic";
const TITLES: Record<string, string> = { ct: "Statuts contacts", acc: "Statuts comptes", jc: "Catégories", ap: "Canaux d'approche" };

/** Admin › Listes de valeurs : statuts contacts / comptes, catégories, canaux d'approche (viewAdmin0). */
export default async function ValueListPage({ params }: { params: Promise<{ kind: string }> }) {
  await getMe();
  const { kind } = await params; if (!TITLES[kind]) notFound();
  const db = getDb();
  const items = await db.valueList.findMany({ where: { kind }, orderBy: [{ sort: "asc" }, { value: "asc" }] });
  // Colonne et table issues d'une table constante (jamais de la requête) : SQL sans interpolation libre.
  const COL = { ct: Prisma.sql`status`, jc: Prisma.sql`job_category`, ap: Prisma.sql`approach_channel` } as const;
  const counts = kind === "acc"
    ? await db.$queryRaw<{ v: string; n: number }[]>`SELECT status AS v, count(*)::int AS n FROM accounts WHERE deleted_at IS NULL GROUP BY 1`
    : await db.$queryRaw<{ v: string; n: number }[]>`SELECT ${COL[kind as keyof typeof COL]} AS v, count(*)::int AS n FROM contacts WHERE deleted_at IS NULL GROUP BY 1`;
  const used = new Map(counts.map((c) => [c.v, c.n]));
  return <ValueListAdmin kind={kind as "ct" | "acc" | "jc" | "ap"} title={TITLES[kind]} items={items.map((i) => ({ value: i.value, label: i.label || i.value, color: i.color || "s-grey", isSystem: i.isSystem, used: used.get(i.value) ?? 0 }))} usedLabel={kind === "acc" ? "Comptes" : "Contacts"} />;
}

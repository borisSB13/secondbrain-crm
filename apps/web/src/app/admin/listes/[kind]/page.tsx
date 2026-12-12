import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import ValueListAdmin from "./ValueListAdmin";

export const dynamic = "force-dynamic";
const TITLES: Record<string, string> = { ct: "Statuts contacts", acc: "Statuts comptes", jc: "Catégories", ap: "Canaux d'approche" };

/** Admin › Listes de valeurs : statuts contacts / comptes, catégories, canaux d'approche (viewAdmin0). */
export default async function ValueListPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params; if (!TITLES[kind]) notFound();
  const db = getDb();
  const items = await db.valueList.findMany({ where: { kind }, orderBy: [{ sort: "asc" }, { value: "asc" }] });
  const col = kind === "ct" || kind === "jc" || kind === "ap" ? (kind === "ct" ? "status" : kind === "jc" ? "job_category" : "approach_channel") : "status";
  const counts = kind === "acc"
    ? await db.$queryRawUnsafe<{ v: string; n: number }[]>(`SELECT status AS v, count(*)::int AS n FROM accounts WHERE deleted_at IS NULL GROUP BY 1`)
    : await db.$queryRawUnsafe<{ v: string; n: number }[]>(`SELECT ${col} AS v, count(*)::int AS n FROM contacts WHERE deleted_at IS NULL GROUP BY 1`);
  const used = new Map(counts.map((c) => [c.v, c.n]));
  return <ValueListAdmin kind={kind as "ct" | "acc" | "jc" | "ap"} title={TITLES[kind]} items={items.map((i) => ({ value: i.value, label: i.label || i.value, color: i.color || "s-grey", isSystem: i.isSystem, used: used.get(i.value) ?? 0 }))} usedLabel={kind === "acc" ? "Comptes" : "Contacts"} />;
}

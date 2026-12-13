import { notFound, redirect } from "next/navigation";
import { getDb } from "@/lib/db";

/**
 * La fiche contact n'existe plus en page dédiée : elle s'ouvre dans le bandeau latéral (?c=<id>) sur la page du compte.
 * Les anciens liens /contacts/<id> (favoris, liens copiés) sont redirigés.
 */
export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await getDb().contact.findUnique({ where: { id }, select: { accountId: true, deletedAt: true } });
  if (!c || c.deletedAt) notFound();
  redirect(`/comptes/${c.accountId}?c=${encodeURIComponent(id)}`);
}

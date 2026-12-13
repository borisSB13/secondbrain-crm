import { redirect } from "next/navigation";

/** Ancienne page « Nouveau contact » : la création se fait désormais en pop-up depuis la liste. */
export default async function NewContactPage({ searchParams }: { searchParams: Promise<{ compte?: string }> }) {
  const { compte } = await searchParams;
  redirect(`/contacts?nouveau=1${compte ? `&compte=${encodeURIComponent(compte)}` : ""}`);
}

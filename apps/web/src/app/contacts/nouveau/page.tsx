import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import ContactForm from "@/components/ContactForm";

export default async function NewContactPage({ searchParams }: { searchParams: Promise<{ compte?: string }> }) {
  const [{ compte }, cfg, accounts] = await Promise.all([searchParams, getConfig(), getDb().account.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } })]);
  const accountId = compte && accounts.some((a) => a.id === compte) ? compte : accounts[0]?.id ?? "";
  const colleagues = accountId ? await getDb().contact.findMany({ where: { accountId, deletedAt: null }, select: { id: true, firstName: true, lastName: true, title: true } }) : [];
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-xl font-semibold">Nouveau contact</h1>
      <ContactForm cfg={cfg} accounts={accounts} colleagues={colleagues} initial={{ accountId, firstName: "", lastName: "", title: "", email: "", phone: "", phone2: "", linkedinUrl: "", status: "Pas adressé", approachChannel: "", approachedBy: "", jobCategory: "", isKeyPeople: false, campaign: "", country: "", city: "", cityCountry: "", managerId: "", notes: "", events: [] }} />
    </div>
  );
}

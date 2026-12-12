import { probableContactDups } from "@/app/actions/merge";
import AccountMerge from "./AccountMerge";
import ContactMerge from "./ContactMerge";

export const dynamic = "force-dynamic";

/** Admin › Doublons & fusions : fusion de comptes, fusion de contacts et doublons probables. */
export default async function DoublonsPage() {
  const dups = await probableContactDups();
  return (
    <div className="flex flex-col gap-4">
      <AccountMerge />
      <ContactMerge dups={dups} />
    </div>
  );
}

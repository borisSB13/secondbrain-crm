import Link from "next/link";
import { campaignsList } from "@/lib/outreach/queries";
import OutreachKpis from "../OutreachKpis";
import CampaignsList from "./CampaignsList";

export const dynamic = "force-dynamic";

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ qui?: string }> }) {
  const sp = await searchParams; const owner = sp.qui === "BL" || sp.qui === "PM" ? sp.qui : undefined;
  const rows = await campaignsList(owner);
  return (
    <>
      <div className="mb-3 flex justify-end"><Link href="/outreach/campaigns/new" className="btn-primary">+ Nouvelle campaign</Link></div>
      <OutreachKpis owner={owner} />
      <CampaignsList rows={rows} />
    </>
  );
}

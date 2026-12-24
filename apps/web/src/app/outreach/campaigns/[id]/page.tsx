import { notFound } from "next/navigation";
import { campaignDetail } from "@/lib/outreach/queries";
import { getMe } from "@/lib/me";
import CampaignView from "./CampaignView";

export const dynamic = "force-dynamic";

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nouvelle?: string; onglet?: string }> }) {
  const [{ id }, sp, me] = await Promise.all([params, searchParams, getMe()]);
  const c = await campaignDetail(id); if (!c) notFound();
  return <CampaignView campaign={c} me={me} initialTab={sp.nouvelle ? "etapes" : sp.onglet === "prospects" || sp.onglet === "etapes" || sp.onglet === "historique" ? sp.onglet : "suivi"} justCreated={!!sp.nouvelle} />;
}

import { getConfig } from "@/lib/config";
import { templatesList } from "@/lib/outreach/queries";
import { selectionFacets } from "@/lib/outreach/select";
import NewCampaign from "./NewCampaign";
import { todayParis } from "@/lib/outreach/settings";

export const dynamic = "force-dynamic";

export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ template?: string }> }) {
  const sp = await searchParams;
  const [cfg, templates, facets] = await Promise.all([getConfig(), templatesList(), selectionFacets()]);
  return <NewCampaign templates={templates} templateId={sp.template ?? ""} events={cfg.events} facets={facets} lists={{ acc: cfg.acc, jc: cfg.jc, ct: cfg.ct, users: cfg.users }} today={todayParis()} />;
}

import { Suspense } from "react";
import { activeCampaignCount } from "@/lib/outreach/queries";
import OutreachTabs from "./OutreachTabs";

export const dynamic = "force-dynamic";

/** Outreach (Lead Zeppelin intégré au CRM) : Templates · Campaigns · Envois planifiés · Règles. */
export default async function OutreachLayout({ children }: { children: React.ReactNode }) {
  const n = await activeCampaignCount();
  return (
    <div className="flex flex-col">
      <h1 className="sr-only">Outreach</h1>
      <Suspense fallback={<div className="otabs" />}><OutreachTabs campaigns={n} /></Suspense>
      {children}
    </div>
  );
}

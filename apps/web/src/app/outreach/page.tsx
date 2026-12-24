import { templatesList } from "@/lib/outreach/queries";
import OutreachKpis from "./OutreachKpis";
import TemplatesList from "./TemplatesList";

export const dynamic = "force-dynamic";

export default async function OutreachTemplatesPage({ searchParams }: { searchParams: Promise<{ qui?: string }> }) {
  const sp = await searchParams; const owner = sp.qui === "BL" || sp.qui === "PM" ? sp.qui : undefined;
  const templates = await templatesList();
  return (
    <>
      <OutreachKpis owner={owner} />
      <TemplatesList templates={templates} />
    </>
  );
}

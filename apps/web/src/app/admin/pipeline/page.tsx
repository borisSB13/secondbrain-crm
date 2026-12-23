import { getMe } from "@/lib/me";
import { getDb } from "@/lib/db";
import { pipelineSettings } from "@/lib/queries/pipeline";
import PipelineAdmin from "./PipelineAdmin";

export const dynamic = "force-dynamic";

/** Admin › Pipeline (§6) : probabilités par étape, objectifs annuels, feuille Google, import Forecast.xlsx. */
export default async function PipelineAdminPage() {
  await getMe();
  const [settings, counts] = await Promise.all([pipelineSettings(), getDb().deal.groupBy({ by: ["stage"], _count: { _all: true }, where: { deletedAt: null } })]);
  return <PipelineAdmin settings={settings} counts={Object.fromEntries(counts.map((c) => [c.stage, c._count._all]))} />;
}

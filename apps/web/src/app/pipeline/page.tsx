import { getMe } from "@/lib/me";
import { pipelineData } from "@/lib/queries/pipeline";
import Pipeline from "./Pipeline";

export const dynamic = "force-dynamic";

/** Pipeline (deals / forecast) : filtres, KPIs, bandeau trimestriel, Kanban · Par trimestre · Tableau, éditeur de deal. */
export default async function PipelinePage() {
  const me = await getMe();
  const { deals, settings, prefs, users } = await pipelineData(me);
  return <Pipeline me={me} deals={deals} settings={settings} prefs={prefs} users={users} />;
}

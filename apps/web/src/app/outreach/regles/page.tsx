import { outreachSettings } from "@/lib/outreach/settings";
import { outreachAccounts } from "@/lib/outreach/queries";
import { unipileConfigured } from "@/lib/outreach/unipile";
import RulesForm from "./RulesForm";

export const dynamic = "force-dynamic";

export default async function ReglesPage() {
  const [settings, accounts] = await Promise.all([outreachSettings(), outreachAccounts()]);
  return <RulesForm settings={settings} accounts={accounts} unipile={unipileConfigured()} webhookSecret={!!process.env.UNIPILE_WEBHOOK_SECRET && process.env.UNIPILE_WEBHOOK_SECRET !== "-"} />;
}

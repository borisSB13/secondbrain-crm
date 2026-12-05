import { getConfig } from "@/lib/config";
import AccountsList from "./AccountsList";

export default async function AccountsPage() {
  const cfg = await getConfig();
  return <AccountsList cfg={{ acc: cfg.acc, users: cfg.users }} />;
}

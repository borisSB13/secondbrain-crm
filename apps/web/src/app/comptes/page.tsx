import { getConfig } from "@/lib/config";
import AccountsList from "./AccountsList";

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ nouveau?: string }> }) {
  const [cfg, sp] = await Promise.all([getConfig(), searchParams]);
  return <AccountsList cfg={{ acc: cfg.acc, users: cfg.users }} nouveau={sp.nouveau === "1"} />;
}

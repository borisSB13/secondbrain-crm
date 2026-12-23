import { getConfig } from "@/lib/config";
import { getMe } from "@/lib/me";
import AccountsList from "./AccountsList";

export default async function AccountsPage({ searchParams }: { searchParams: Promise<{ nouveau?: string }> }) {
  const [cfg, sp, me] = await Promise.all([getConfig(), searchParams, getMe()]);
  return <AccountsList cfg={{ acc: cfg.acc, users: cfg.users }} nouveau={sp.nouveau === "1"} me={me} />;
}

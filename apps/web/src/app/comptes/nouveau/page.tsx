import { getConfig } from "@/lib/config";
import AccountForm from "@/components/AccountForm";

export default async function NewAccountPage() {
  const cfg = await getConfig();
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-xl font-semibold">Nouveau compte</h1>
      <AccountForm cfg={cfg} initial={{ name: "", region: "", country: "", ownerCode: "", isTarget: false, isQualified: false, employees: null, fieldReps: null, segment: "", status: "0. Unknown", industry: "", crmInPlace: "", nbaTool: "", rfpTool: "", voiceReporting: "", marketingTool: "", notes: "" }} />
    </div>
  );
}

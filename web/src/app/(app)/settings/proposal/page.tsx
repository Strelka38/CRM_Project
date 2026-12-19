import { redirect } from "next/navigation";
import { KpTemplatesSettings } from "@/components/KpTemplatesSettings";
import { isManager } from "@/lib/roles";
import { requireSession } from "@/lib/session";

export default async function ProposalSettingsPage() {
  const session = await requireSession();
  if (!isManager(session.user.role)) redirect("/calendar");
  return <KpTemplatesSettings />;
}

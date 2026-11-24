import { ChannelSettingsForm } from "@/components/ChannelSettingsForm";
import { isAdmin } from "@/lib/roles";
import { requireSession } from "@/lib/session";
import { redirect } from "next/navigation";

export default async function ChannelSettingsPage() {
  const session = await requireSession();
  if (!isAdmin(session.user.role)) redirect("/calendar");
  return <ChannelSettingsForm />;
}

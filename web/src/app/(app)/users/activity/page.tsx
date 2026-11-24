import { redirect } from "next/navigation";
import { UserActivityBoard } from "@/components/UserActivityBoard";
import { roleHasPermission } from "@/lib/permission-tree";
import { requireSession } from "@/lib/session";

export default async function UserActivityPage() {
  const session = await requireSession();
  if (
    !roleHasPermission(session.user.role, "section.users", session.permissions)
  ) {
    redirect("/calendar");
  }
  return <UserActivityBoard />;
}

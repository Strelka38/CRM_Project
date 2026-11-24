import { redirect } from "next/navigation";
import { RoleAccessTree } from "@/components/RoleAccessTree";
import { isAdmin } from "@/lib/roles";
import { requireSession } from "@/lib/session";
import { isSuperAdmin } from "@/lib/super-admin";

export default async function RoleAccessPage() {
  const session = await requireSession();
  if (!isAdmin(session.user.role)) redirect("/calendar");
  const personalAccess = await isSuperAdmin(session.user.id);
  return (
    <RoleAccessTree
      initialOverrides={session.permissions}
      personalAccess={personalAccess}
    />
  );
}

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";

export default async function PayoutTimesheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ periodYm?: string; period?: string }>;
}) {
  const session = await requireSession();
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { canAccessPayments: true },
  });
  if (!user?.canAccessPayments) redirect("/calendar");
  const { userId } = await params;
  const query = await searchParams;
  const ym = query.periodYm || query.period || "";
  const next = new URLSearchParams({ user: userId });
  if (ym) next.set("ym", ym);
  redirect(`/payouts?${next.toString()}`);
}

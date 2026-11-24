import { redirect } from "next/navigation";

export default function UnpaidPage() {
  redirect("/payouts?tab=events");
}

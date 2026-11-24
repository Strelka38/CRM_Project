import type { Metadata } from "next";
import { TimesheetView } from "@/components/TimesheetView";

export const metadata: Metadata = {
  title: "Табель — BaikalStageGroup CRM",
};

export default function TimesheetPage() {
  return <TimesheetView />;
}

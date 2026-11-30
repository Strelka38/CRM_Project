import { LIFECYCLE_LABELS, LIFECYCLE_STATUSES } from "@/components/ui/Badge";
import type { Lifecycle } from "./types";

export const LIFE_OPTS: { value: Lifecycle; label: string }[] =
  LIFECYCLE_STATUSES.map((value) => ({
    value,
    label: LIFECYCLE_LABELS[value],
  }));

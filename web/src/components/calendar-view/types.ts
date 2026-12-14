import type { CalendarEntryKind } from "@/components/CalendarEntryFormModal";
import type { LifecycleStatus } from "@/components/ui/Badge";
import type { CatalogOwnerValue } from "@/lib/catalog-owner";

export type Quote = {
  id: string;
  proposalNumber: string;
  eventName: string;
  client: string;
  date: string;
  eventDate: string | null;
  mountDate: string;
  mountDurationDays: number;
  demountDate: string;
  demountDurationDays: number;
  durationDays: number;
  lifecycle: LifecycleStatus;
  invoiceRequired: boolean;
  paid: boolean;
  calendarOwners?: CatalogOwnerValue[];
  /** Индивидуальный цвет. Пусто/нет = цвет менеджера / фирмы. */
  eventColor?: string | null;
  owner?: {
    owners?: CatalogOwnerValue[];
    eventColor?: string | null;
  } | null;
  staffVacantCount?: number;
  staffVacant?: string;
  brief?: string;
  /** Я менеджер мероприятия или назначен на него. */
  mine?: boolean;
};

export type CalendarEntryRow = {
  id: string;
  kind: CalendarEntryKind;
  date: string;
  durationDays?: number;
  title: string;
  note: string;
  startTime: string | null;
  endTime: string | null;
  responsibleUser: { id: string; name: string } | null;
  client: { id: string; companyName: string } | null;
  assignees: Array<{
    userId: string;
    user: { id: string; name: string; firstName: string; lastName: string };
  }>;
};

export type CalItem =
  | {
      type: "quote";
      id: string;
      start: Date;
      end: Date;
      quote: Quote;
      label: string;
      color: string;
      ink: string;
      subtitle: string;
    }
  | {
      type: "entry";
      id: string;
      start: Date;
      end: Date;
      entry: CalendarEntryRow;
      label: string;
      color: string;
      subtitle: string;
    };

export type EventSeg = {
  item: CalItem;
  startCol: number;
  span: number;
  lane: number;
  continuesLeft: boolean;
  continuesRight: boolean;
};

export type CreateMenuState = {
  date: Date;
  x: number;
  y: number;
};

export type FormState = {
  kind: CalendarEntryKind;
  dateKey: string;
  entryId?: string | null;
};

export type CalendarDensity = {
  maxLanes: number;
  laneHeight: number;
  laneGap: number;
  dayNumHeight: number;
  overflowRow: number;
};

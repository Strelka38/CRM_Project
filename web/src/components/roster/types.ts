import type { RosterItem } from "@/lib/roster";

export type RosterSeg = {
  item: RosterItem;
  startCol: number;
  span: number;
  lane: number;
  continuesLeft: boolean;
  continuesRight: boolean;
  header?: boolean;
};

export type Density = {
  laneHeight: number;
  laneGap: number;
  dayNumHeight: number;
};

export type ScheduleConflict = {
  quoteId: string;
  proposalNumber: string;
  eventName: string;
  overlapDates: string[];
};

export type DayOffConflict = {
  id: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  title: string;
  note: string;
  overlapDates: string[];
};

export type CalendarBusyConflict = {
  id: string;
  kind: "RENTAL" | "TASK";
  date: string;
  title: string;
  role: "responsible" | "assignee";
  overlapDates: string[];
};

export type DragState =
  | {
      mode: "move";
      itemId: string;
      x: number;
      y: number;
      moved: boolean;
    }
  | {
      mode: "user";
      userId: string;
      kind: "staff" | "freelancer";
      name: string;
      x: number;
      y: number;
      moved: boolean;
    }
  | {
      mode: "resize";
      itemId: string;
      edge: "start" | "end";
      start: string;
      end: string;
    };

export type ConflictWarnState = {
  userName: string;
  userId: string;
  itemId: string;
  conflicts: ScheduleConflict[];
  dayOffs: DayOffConflict[];
  calendarBusy: CalendarBusyConflict[];
};

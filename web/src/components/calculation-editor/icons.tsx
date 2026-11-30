import {
  ICON_SIZE,
  IconArrowBackUp,
  IconChevronLeft,
  IconFileSpreadsheet,
} from "@/components/ui/icons";

export function IconExcel() {
  return <IconFileSpreadsheet size={ICON_SIZE.bar} />;
}

export function IconBack() {
  return <IconChevronLeft size={ICON_SIZE.bar} />;
}

export function IconReset() {
  return <IconArrowBackUp size={ICON_SIZE.lg} />;
}

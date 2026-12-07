"use client";

import { usePathname } from "next/navigation";
import { NavGroupMenu } from "@/components/ui/NavGroupMenu";
import {
  isNavItemActive,
  navGroupIsActive,
  navMenuItems,
} from "@/lib/nav-sections";

export function DatabaseMenu({
  showBackup = false,
  variant = "sidebar",
  allowedHrefs,
  mobile = false,
}: {
  showBackup?: boolean;
  variant?: "sidebar" | "top";
  allowedHrefs?: readonly string[];
  mobile?: boolean;
}) {
  const pathname = usePathname();
  const items = navMenuItems("database", {
    showBackup,
    mobile,
    allowedHrefs,
  });
  const active = navGroupIsActive(pathname, "database", {
    showBackup,
    allowedHrefs,
  });

  return (
    <NavGroupMenu
      label="База Данных"
      items={items}
      active={active}
      isItemActive={(item) => isNavItemActive(pathname, item.href, item.exactActive)}
      variant={variant}
      align="right"
    />
  );
}

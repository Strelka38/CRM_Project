"use client";

import { usePathname } from "next/navigation";
import { NavGroupMenu } from "@/components/ui/NavGroupMenu";
import {
  isNavItemActive,
  navGroupIsActive,
  navMenuItems,
} from "@/lib/nav-sections";

export function SettingsMenu({
  variant = "sidebar",
  allowedHrefs,
}: {
  variant?: "sidebar" | "top";
  allowedHrefs?: readonly string[];
}) {
  const pathname = usePathname();
  const items = navMenuItems("settings", {
    showBackup: true,
    mobile: variant === "sidebar",
    allowedHrefs,
  });
  const active = navGroupIsActive(pathname, "settings", {
    showBackup: true,
    allowedHrefs,
  });

  return (
    <NavGroupMenu
      label="Настройки"
      items={items}
      active={active}
      isItemActive={(item) => isNavItemActive(pathname, item.href, item.exactActive)}
      variant={variant}
      align="right"
    />
  );
}

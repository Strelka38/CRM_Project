"use client";

import { useEffect, useState } from "react";
import { fetchStaffPeople } from "./api";
import type { StaffPerson } from "./types";

/** Сотрудники для выбора получателя аренды / компенсации. */
export function useStaffPeople() {
  const [staffPeople, setStaffPeople] = useState<StaffPerson[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetchStaffPeople()
      .then((list) => {
        if (cancelled || !list) return;
        setStaffPeople(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return staffPeople;
}

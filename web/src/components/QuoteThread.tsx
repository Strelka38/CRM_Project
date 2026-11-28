"use client";

import { EventChat } from "@/components/EventChat";

export function QuoteThread({
  quoteId,
  title,
  onClose,
}: {
  quoteId: string;
  title: string;
  onClose: () => void;
}) {
  return (
    <EventChat
      quoteId={quoteId}
      title={title}
      audience="staff"
      onClose={onClose}
    />
  );
}

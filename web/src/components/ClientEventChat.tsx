"use client";

import { EventChat } from "@/components/EventChat";

export function ClientEventChat({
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
      audience="client"
      onClose={onClose}
    />
  );
}

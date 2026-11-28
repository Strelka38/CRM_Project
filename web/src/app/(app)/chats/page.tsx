import { Suspense } from "react";
import { ChatsView } from "@/components/ChatsView";

export default function ChatsPage() {
  return (
    <Suspense fallback={<p className="px-4 py-6 text-sm text-[var(--muted)]">Загрузка чатов…</p>}>
      <ChatsView />
    </Suspense>
  );
}

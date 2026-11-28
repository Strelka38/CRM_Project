import { prisma } from "@/lib/db";
import { currentClientId } from "@/lib/client-session";

/** Кабинет может открыть чат только своего клиента. */
export async function clientOwnsQuote(quoteId: string) {
  const accountId = await currentClientId();
  if (!accountId) return null;
  const account = await prisma.clientAccount.findUnique({
    where: { id: accountId },
    select: {
      id: true,
      name: true,
      email: true,
      clientId: true,
      client: { select: { eventChat: true } },
    },
  });
  if (!account?.clientId) return null;
  const quote = await prisma.quote.findFirst({
    where: { id: quoteId, clientId: account.clientId },
    select: { id: true, eventName: true, proposalNumber: true },
  });
  if (!quote) return null;
  return {
    account: {
      id: account.id,
      name: account.name,
      email: account.email,
      clientId: account.clientId,
    },
    quote,
    eventChat: account.client?.eventChat ?? false,
  };
}

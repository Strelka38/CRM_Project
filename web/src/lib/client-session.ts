import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export const CLIENT_COOKIE = "crm_client";

function secret() {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "";
}

export function signClientId(id: string): string {
  const key = secret();
  if (!key) throw new Error("Нет секрета сессии");
  const mac = createHmac("sha256", key).update(id).digest("base64url");
  return `${id}.${mac}`;
}

export function readClientId(token: string | undefined | null): string | null {
  const key = secret();
  if (!token || !key) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = token.slice(0, dot);
  const mac = token.slice(dot + 1);
  const expected = createHmac("sha256", key).update(id).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return id;
}

export async function currentClientId(): Promise<string | null> {
  const jar = await cookies();
  return readClientId(jar.get(CLIENT_COOKIE)?.value);
}

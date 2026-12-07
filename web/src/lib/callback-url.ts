/** Same-origin path kept across the login redirect. Anything else opens the calendar. */
export function safeCallbackUrl(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/calendar";
  const path = raw.split("?")[0] ?? "";
  if (
    path.startsWith("/login") ||
    path.startsWith("/brand/") ||
    path.startsWith("/api/")
  ) {
    return "/calendar";
  }
  if (/\.[a-z0-9]+$/i.test(path)) return "/calendar";
  return raw;
}

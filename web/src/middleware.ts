import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/lib/auth.config";
import { safeCallbackUrl } from "@/lib/callback-url";

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isLoggedIn = !!req.auth;
  const isLogin = pathname.startsWith("/login");
  const isAuthApi = pathname.startsWith("/api/auth");
  const isPublicQr =
    pathname.startsWith("/q/") || pathname.startsWith("/api/q/");
  const isPublicQuote =
    pathname.startsWith("/kp/") || pathname.startsWith("/api/kp/");
  const isEmailConfirm =
    pathname === "/confirm-email" || pathname.startsWith("/api/email-confirm");
  const isTelegramWebhook = pathname === "/api/telegram/webhook";
  const isClientPortal =
    pathname.startsWith("/client") || pathname.startsWith("/api/client");

  if (isAuthApi) return NextResponse.next();
  if (isPublicQr || isPublicQuote || isEmailConfirm || isTelegramWebhook || isClientPortal) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/brand/")) return NextResponse.next();
  if (pathname === "/sw.js" || pathname === "/manifest.webmanifest") {
    return NextResponse.next();
  }
  if (pathname === "/api/pdf-worker") return NextResponse.next();
  if (pathname.startsWith("/api/brand")) return NextResponse.next();

  if (!isLoggedIn && !isLogin) {
    const url = new URL("/login", req.nextUrl.origin);
    url.searchParams.set("callbackUrl", `${pathname}${req.nextUrl.search}`);
    return NextResponse.redirect(url);
  }

  if (isLoggedIn && isLogin) {
    const next = safeCallbackUrl(req.nextUrl.searchParams.get("callbackUrl"));
    return NextResponse.redirect(new URL(next, req.nextUrl.origin));
  }

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-pathname", pathname);
  return NextResponse.next({ request: { headers: requestHeaders } });
});

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|fonts/|brand/|sw\\.js|manifest\\.webmanifest).*)",
  ],
};

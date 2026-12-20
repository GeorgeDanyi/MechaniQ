import { createMiddlewareClient } from "@supabase/auth-helpers-nextjs";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  const response = NextResponse.next();
  const hasSupabaseEnv =
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) && Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

  // Fail closed if Supabase auth environment variables are missing
  if (!hasSupabaseEnv) {
    return NextResponse.json(
      { error: "Konfigurace autentizace není dostupná." },
      { status: 503 }
    );
  }

  const { pathname } = request.nextUrl;
  const isApiRoute = pathname.startsWith("/api/");
  const isAuthCallback = pathname === "/auth/callback";
  const isPublicPage =
    pathname === "/" ||
    pathname === "/vop" ||
    pathname === "/ochrana-udaju" ||
    pathname.startsWith("/stav/") ||
    pathname.startsWith("/odhlasit/") ||
    pathname.startsWith("/objednat/") ||
    pathname.startsWith("/pozvanka/");

  if (isApiRoute || isAuthCallback || isPublicPage) {
    return response;
  }

  const supabase = createMiddlewareClient({ req: request, res: response });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isGuestOnlyAuthPage =
    pathname === "/login" || pathname === "/register" || pathname === "/forgot-password";
  const isResetPasswordPage = pathname === "/reset-password";

  if (!user && !isGuestOnlyAuthPage && !isResetPasswordPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && isGuestOnlyAuthPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

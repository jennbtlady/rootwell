import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Runs before every page request. Refreshes the Supabase session cookie and does
 * the cheap, optimistic sign-in check. Role and MFA checks need the database and
 * live in the /app layout instead, as the Next.js docs advise.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getClaims verifies the token locally and refreshes it when needed.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const path = request.nextUrl.pathname;

  const redirectWithCookies = (to: string) => {
    const target = request.nextUrl.clone();
    const [pathname, search] = to.split("?");
    target.pathname = pathname!;
    target.search = search ? `?${search}` : "";
    if ((to === "/sign-in" || to === "/sign-up") && path !== "/") target.searchParams.set("next", path + request.nextUrl.search);
    const r = NextResponse.redirect(target);
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    return r;
  };

  // Whole path segments only: "/apple-icon.png" must not count as "/app".
  const under = (p: string) => path === p || path.startsWith(`${p}/`);
  // A walker who just paid for their entry (the walk flow) is usually new: send them to
  // sign-up, which offers sign-in too. Everyone else goes to sign-in.
  if (!signedIn && under("/fundraise/start") && request.nextUrl.searchParams.has("order")) return redirectWithCookies("/sign-up");
  if (!signedIn && (under("/app") || under("/mfa") || under("/account") || under("/fundraise"))) return redirectWithCookies("/sign-in");
  // Signed in already: go where the sign-in was for (a supporter's fundraising page, say),
  // never off this site. The form's own refresh lands here right after signing in.
  if (signedIn && (path === "/sign-in" || path === "/sign-up")) {
    const next = request.nextUrl.searchParams.get("next");
    const safe = next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/app";
    return redirectWithCookies(safe);
  }
  return response;
}

export const config = {
  // Everything except static assets and the API, which checks its own bearer token.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icon-.*\\.png|api/).*)"],
};

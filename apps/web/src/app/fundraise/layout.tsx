import Link from "next/link";
import { getMe } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { Button, ConfirmHost, ToastHost } from "@/components/ui";
import { Logo } from "@/components/brand/logo";

/**
 * A supporter's own fundraising (the Mutt Strut stage). Signed in with a supporter account,
 * which is not a staff membership: no organization's records are reachable from here.
 */
export default async function FundraiseLayout({ children }: LayoutProps<"/fundraise">) {
  const session = await requireSession();
  const me = await withSession(session, (tx) => getMe(tx, session.userId));
  return (
    <ToastHost>
      <ConfirmHost>
        <div className="flex min-h-full flex-1 flex-col">
          <a href="#main" className="sr-only rounded-30 bg-background-body px-4 py-2 text-30 font-semibold text-text-link shadow-focus focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50">
            Skip to main content
          </a>
          <header className="border-b border-border-weaker bg-background-body">
            <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-4 py-3">
              <Link href="/fundraise" className="rounded-20 outline-none focus-visible:shadow-focus">
                <Logo />
              </Link>
              <div className="flex items-center gap-3">
                <span className="hidden text-30 text-text-weak sm:inline">{me?.fullName || session.email}</span>
                <form action="/auth/sign-out" method="post">
                  <Button type="submit" variant="link" size="small">
                    Sign out
                  </Button>
                </form>
              </div>
            </div>
          </header>
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 outline-none">
            {children}
          </main>
        </div>
      </ConfirmHost>
    </ToastHost>
  );
}

import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { safeNextPath } from "@/lib/session";
import { walkerFromNext } from "@/lib/walker";
import { anchorClass } from "@/components/ui/text";
import Link from "next/link";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  // Someone making a fundraising page is a supporter, not a new organization.
  const supporter = next.startsWith("/fundraise");
  // The walk flow: prefill the name and email from the order they just paid for.
  const walker = await walkerFromNext(next);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Create your account</CardTitle>
        <CardDescription>{supporter ? "Then make your fundraising page. It takes a minute." : "Then set up your organization. It takes a minute."}</CardDescription>
      </CardHeader>
      <CardContent>
        <SignUpForm next={next} initialName={walker?.buyerName} initialEmail={walker?.buyerEmail} />
        {supporter && (
          <p className="mt-4 text-30">
            Already have an account?{" "}
            <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className={anchorClass}>
              Sign in
            </Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

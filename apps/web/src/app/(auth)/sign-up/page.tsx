import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { safeNextPath } from "@/lib/session";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  // Someone making a fundraising page is a supporter, not a new organization.
  const supporter = next.startsWith("/fundraise");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Create your account</CardTitle>
        <CardDescription>{supporter ? "Then make your fundraising page. It takes a minute." : "Then set up your organization. It takes a minute."}</CardDescription>
      </CardHeader>
      <CardContent>
        <SignUpForm next={next} />
      </CardContent>
    </Card>
  );
}

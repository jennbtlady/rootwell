import { notFound } from "next/navigation";
import { getOrg } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";

/** Events and tickets: the events module only. */
export default async function EventsLayout({ params, children }: LayoutProps<"/app/orgs/[orgId]/fundraising/events">) {
  const { orgId } = await params;
  const session = await requireSession();
  const org = await withSession(session, (tx) => getOrg(tx, orgId));
  if (!org?.modules.includes("events")) notFound();
  return children;
}

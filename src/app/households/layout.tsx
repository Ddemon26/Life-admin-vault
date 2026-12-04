import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { messages } from "@/messages/en";
import { signOut } from "@/server/auth/actions";
import { getSession } from "@/server/auth/auth";

export default async function HouseholdLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/login");
  const { navigation } = messages;

  return (
    <>
      <nav className="mb-7 flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
        <Link className="text-link" href="/households">
          {navigation.households}
        </Link>
        <Link className="text-link" href="/status">
          {navigation.instanceStatus}
        </Link>
        <form action={signOut} className="ml-auto">
          <button type="submit" className="secondary-button">
            {navigation.signOut}
          </button>
        </form>
      </nav>
      {children}
    </>
  );
}

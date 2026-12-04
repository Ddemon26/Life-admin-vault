import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { messages } from "@/messages/en";
import { getSession } from "@/server/auth/auth";
import { listHouseholds } from "@/server/households/access";

export default async function Households() {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/login");
  const households = await listHouseholds(session.user.id);
  const text = messages.household;

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        {text.list}
      </h1>
      <p className="mt-3 text-muted-foreground">{text.listDescription}</p>
      {households.length ? (
        <ul className="mt-7 grid gap-3 sm:grid-cols-2">
          {households.map(({ id, name, role }) => (
            <li key={id} className="min-w-0">
              <Link
                href={`/households/${id}`}
                className="block h-full rounded-xl"
              >
                <Card className="h-full transition-colors hover:border-ring">
                  <CardContent className="flex flex-col gap-2">
                    <span className="font-semibold break-words">{name}</span>
                    <span className="text-sm text-muted-foreground">
                      {text.roles[role]}
                    </span>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-7">{text.empty}</p>
      )}
    </>
  );
}

import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { DocumentDashboard } from "@/components/document-dashboard";
import {
  InviteForm,
  MembershipForms,
  PersonForm,
} from "@/components/household-forms";
import { Card, CardContent } from "@/components/ui/card";
import { messages } from "@/messages/en";
import { getSession } from "@/server/auth/auth";
import { mayWriteHousehold } from "@/server/billing/entitlements";
import { getHouseholdSummary } from "@/server/households/queries";

export default async function Household({
  params,
}: PageProps<"/households/[householdId]">) {
  const session = await getSession();
  if (!session?.user.emailVerified) redirect("/login");
  const { householdId } = await params;
  if (!z.uuid().safeParse(householdId).success) notFound();
  const summary = await getHouseholdSummary(householdId, session.user.id);
  if (!summary) notFound();

  const { household, members, profiles } = summary;
  const text = messages.household;
  const isOwner = household.role === "owner";
  const writable = await mayWriteHousehold(householdId);
  const canWrite = writable && household.role !== "viewer";

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight break-words sm:text-4xl">
        {household.name}
      </h1>
      <p className="mt-2 text-muted-foreground">{text.roles[household.role]}</p>
      {!writable && (
        <p className="mt-3 rounded-lg bg-warning-surface px-4 py-3 text-sm text-warning">
          {messages.billing.billingReadOnly}
        </p>
      )}
      <Link
        href={`/households/${householdId}/settings`}
        className="text-link mt-3 inline-block text-sm"
      >
        {messages.navigation.settings}
      </Link>
      <DocumentDashboard
        actor={{ householdId, userId: session.user.id }}
        canWrite={canWrite}
      />
      <section className="mt-8 space-y-4" aria-labelledby="people-heading">
        <h2 id="people-heading" className="text-xl font-semibold">
          {text.people}
        </h2>
        <p className="text-muted-foreground">{text.peopleDescription}</p>
        <Card>
          <CardContent className="space-y-5">
            {profiles.length === 0 && <p>{text.peopleEmpty}</p>}
            {profiles.length > 0 && (
              <ul className="divide-y">
                {profiles.map((person) => (
                  <li
                    key={person.id}
                    className="space-y-3 py-4 first:pt-0 last:pb-0"
                  >
                    <h3 className="font-medium break-words">
                      {person.displayName}
                    </h3>
                    {canWrite ? (
                      <PersonForm
                        householdId={householdId}
                        members={members}
                        person={person}
                      />
                    ) : (
                      person.userId && (
                        <p className="text-sm text-muted-foreground">
                          {
                            members.find(
                              (member) => member.userId === person.userId,
                            )?.name
                          }
                        </p>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canWrite && (
              <PersonForm householdId={householdId} members={members} />
            )}
          </CardContent>
        </Card>
      </section>

      <section className="mt-8 space-y-4" aria-labelledby="members-heading">
        <h2 id="members-heading" className="text-xl font-semibold">
          {text.members}
        </h2>
        <Card>
          <CardContent>
            <ul className="divide-y">
              {members.map((member) => (
                <li key={member.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 font-medium break-words">
                      {member.name}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {text.roles[member.role]}
                    </span>
                  </div>
                  {writable && isOwner && member.role !== "owner" && (
                    <MembershipForms
                      householdId={householdId}
                      memberId={member.id}
                      role={member.role}
                    />
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </section>

      {writable && isOwner && (
        <section className="mt-8 space-y-4" aria-labelledby="invite-heading">
          <h2 id="invite-heading" className="text-xl font-semibold">
            {text.invite}
          </h2>
          <p className="text-muted-foreground">{text.inviteDescription}</p>
          <Card>
            <CardContent>
              <InviteForm householdId={householdId} />
            </CardContent>
          </Card>
        </section>
      )}
    </>
  );
}

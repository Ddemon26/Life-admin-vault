import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { AuthForm } from "@/components/auth-form";
import { messages } from "@/messages/en";
import { getSession } from "@/server/auth/auth";
import { joinHousehold } from "@/server/households/actions";
import { inviteToken, isValidInvite } from "@/server/households/queries";

export default async function Invitation({
  params,
}: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const valid =
    inviteToken.safeParse(token).success && (await isValidInvite(token));
  const session = valid ? await getSession() : null;
  const { household, auth } = messages;
  const matching =
    session?.user.emailVerified &&
    (await isValidInvite(token, session.user.email));

  return (
    <AuthForm title={household.acceptTitle}>
      {!valid ? (
        <p>{household.acceptInvalid}</p>
      ) : matching ? (
        <ActionForm action={joinHousehold} label={household.accept}>
          <input type="hidden" name="token" value={token} />
        </ActionForm>
      ) : session ? (
        <p>{household.acceptWrongEmail}</p>
      ) : (
        <>
          <p>{household.acceptDescription}</p>
          <div className="mt-4 flex flex-wrap gap-4">
            <Link className="primary-button" href={`/login?invite=${token}`}>
              {auth.login}
            </Link>
            <Link className="secondary-button" href={`/signup?invite=${token}`}>
              {auth.signup}
            </Link>
          </div>
        </>
      )}
    </AuthForm>
  );
}

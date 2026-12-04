import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { AuthForm, EmailField, PasswordField } from "@/components/auth-form";
import { messages } from "@/messages/en";
import { reminderReturnPath } from "@/lib/reminders";
import { signIn } from "@/server/auth/actions";
import { getSession } from "@/server/auth/auth";
import { getRuntimeConfig } from "@/server/config";
import { inviteToken } from "@/server/households/queries";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const invite = inviteToken.safeParse(params.invite).data;
  const returnTo = reminderReturnPath.safeParse(params.returnTo).data;
  const session = await getSession();
  if (session?.user.emailVerified)
    redirect(invite ? `/invite/${invite}` : (returnTo ?? "/households"));
  const suffix = invite ? `?invite=${invite}` : "";
  const { auth } = messages;
  const notice =
    params.error || params.notice === "expired"
      ? auth.expiredLink
      : params.notice === "verified"
        ? auth.verified
        : params.notice === "reset"
          ? auth.resetDone
          : undefined;

  return (
    <AuthForm
      title={auth.login}
      description={auth.loginDescription}
      footer={
        <>
          {(invite || getRuntimeConfig().SIGNUPS_ENABLED) && (
            <Link className="text-link" href={`/signup${suffix}`}>
              {auth.signup}
            </Link>
          )}
          <Link
            className="text-link"
            href={`/account-link${suffix || (returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "")}`}
          >
            {auth.emailLink}
          </Link>
          <Link
            className="text-link"
            href={`/account-link?purpose=verify${invite ? `&invite=${invite}` : ""}`}
          >
            {auth.verifyAgain}
          </Link>
          <Link className="text-link" href="/account-link?purpose=reset">
            {auth.forgot}
          </Link>
        </>
      }
    >
      {notice && (
        <p role="status" className="mb-4 rounded-lg bg-muted px-3 py-2 text-sm">
          {notice}
        </p>
      )}
      <ActionForm action={signIn} label={auth.login}>
        {invite && <input type="hidden" name="invite" value={invite} />}
        {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
        <EmailField />
        <PasswordField />
      </ActionForm>
    </AuthForm>
  );
}

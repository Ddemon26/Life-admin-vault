import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { AuthForm, EmailField, PasswordField } from "@/components/auth-form";
import { messages } from "@/messages/en";
import { signUp } from "@/server/auth/actions";
import { getRuntimeConfig } from "@/server/config";
import { inviteToken, isValidInvite } from "@/server/households/queries";

export default async function Signup({ searchParams }: PageProps<"/signup">) {
  const { invite } = await searchParams;
  const token = inviteToken.safeParse(invite).data;
  const valid = token && (await isValidInvite(token));
  const signupOpen = token ? valid : getRuntimeConfig().SIGNUPS_ENABLED;
  const { auth } = messages;

  return (
    <AuthForm
      title={auth.signup}
      description={
        signupOpen
          ? valid
            ? auth.inviteSignupDescription
            : auth.signupDescription
          : undefined
      }
      footer={
        <Link
          className="text-link"
          href={valid ? `/login?invite=${token}` : "/login"}
        >
          {auth.login}
        </Link>
      }
    >
      {signupOpen ? (
        <ActionForm action={signUp} label={auth.signup}>
          {valid && <input type="hidden" name="invite" value={token} />}
          <label className="form-field">
            {auth.name}
            <input name="name" autoComplete="name" required maxLength={100} />
          </label>
          <EmailField />
          <PasswordField create />
        </ActionForm>
      ) : (
        <p>{token ? messages.household.acceptInvalid : auth.unavailable}</p>
      )}
    </AuthForm>
  );
}

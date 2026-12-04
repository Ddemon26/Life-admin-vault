import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { AuthForm, PasswordField } from "@/components/auth-form";
import { messages } from "@/messages/en";
import { resetPassword } from "@/server/auth/actions";

export default async function ResetPassword({
  searchParams,
}: PageProps<"/reset-password">) {
  const { token, error } = await searchParams;
  const valid =
    typeof token === "string" &&
    token.length <= 256 &&
    token.length > 0 &&
    !error;
  const { auth } = messages;

  return (
    <AuthForm
      title={auth.resetTitle}
      footer={
        <Link
          className="text-link"
          href={valid ? "/login" : "/account-link?purpose=reset"}
        >
          {valid ? auth.login : auth.forgot}
        </Link>
      }
    >
      {valid ? (
        <ActionForm action={resetPassword} label={auth.resetTitle}>
          <input type="hidden" name="token" value={token} />
          <PasswordField create reset />
        </ActionForm>
      ) : (
        <p role="alert">{auth.expiredLink}</p>
      )}
    </AuthForm>
  );
}

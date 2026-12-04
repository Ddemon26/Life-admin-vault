import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { AuthForm, EmailField } from "@/components/auth-form";
import { messages } from "@/messages/en";
import { sendAccountLink } from "@/server/auth/actions";
import { inviteToken } from "@/server/households/queries";

export default async function AccountLink({
  searchParams,
}: PageProps<"/account-link">) {
  const params = await searchParams;
  const purpose =
    params.purpose === "verify" || params.purpose === "reset"
      ? params.purpose
      : "login";
  const invite = inviteToken.safeParse(params.invite).data;
  const { auth } = messages;
  const title = {
    verify: auth.verifyAgain,
    reset: auth.resetTitle,
    login: auth.emailLink,
  }[purpose];
  const description = {
    verify: undefined,
    reset: auth.resetRequestDescription,
    login: auth.emailLinkDescription,
  }[purpose];

  return (
    <AuthForm
      title={title}
      description={description}
      footer={
        <Link
          className="text-link"
          href={invite ? `/login?invite=${invite}` : "/login"}
        >
          {auth.login}
        </Link>
      }
    >
      <ActionForm action={sendAccountLink} label={auth.sendLink}>
        <input type="hidden" name="purpose" value={purpose} />
        {invite && <input type="hidden" name="invite" value={invite} />}
        <EmailField />
      </ActionForm>
    </AuthForm>
  );
}

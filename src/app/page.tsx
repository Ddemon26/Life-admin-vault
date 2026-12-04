import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/auth";

export default async function Home() {
  const session = await getSession();
  redirect(session?.user.emailVerified ? "/households" : "/login");
}

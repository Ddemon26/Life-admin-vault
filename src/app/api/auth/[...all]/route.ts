import { getAuth } from "@/server/auth/auth";

export async function GET(request: Request) {
  const path = new URL(request.url).pathname;
  if (
    path === "/api/auth/verify-email" ||
    path === "/api/auth/magic-link/verify" ||
    path.startsWith("/api/auth/reset-password/")
  ) {
    return getAuth().handler(request);
  }
  return new Response(null, { status: 404 });
}

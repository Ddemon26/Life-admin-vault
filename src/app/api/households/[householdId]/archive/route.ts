import { z } from "zod";
import { ArchiveError } from "@/server/archives/errors";
import { exportArchive } from "@/server/archives/export";
import { verifyImportGrant } from "@/server/archives/grant";
import { importArchive } from "@/server/archives/import";
import { getSession } from "@/server/auth/auth";
import { requestIp } from "@/server/auth/rate-limit";
import { BillingError } from "@/server/billing/entitlements";
import { getRuntimeConfig } from "@/server/config";
import { HouseholdError } from "@/server/households/access";

const headers = { "Cache-Control": "private, no-store" };
type Context = RouteContext<"/api/households/[householdId]/archive">;

async function getActor(request: Request, context: Context) {
  const { householdId } = await context.params;
  const session = await getSession();
  if (!session?.user.emailVerified || !z.uuid().safeParse(householdId).success)
    return null;
  return {
    householdId,
    userId: session.user.id,
    ip: requestIp(request.headers),
  };
}

export async function GET(request: Request, context: Context) {
  const actor = await getActor(request, context);
  if (!actor) return new Response(null, { status: 404, headers });
  try {
    return new Response(await exportArchive(actor), {
      headers: {
        ...headers,
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="life-vault.zip"',
      },
    });
  } catch (error) {
    if (error instanceof HouseholdError)
      return new Response(null, { status: 404, headers });
    console.error("A household archive could not be exported.");
    return new Response(null, { status: 503, headers });
  }
}

export async function POST(request: Request, context: Context) {
  const actor = await getActor(request, context);
  if (
    !actor ||
    request.headers.get("origin") !==
      new URL(getRuntimeConfig().APP_URL).origin ||
    !verifyImportGrant(
      request.headers.get("x-life-vault-import"),
      actor.userId,
      actor.householdId,
    )
  ) {
    return Response.json({ code: "forbidden" }, { status: 403, headers });
  }
  if (
    !request.body ||
    request.headers.get("content-type") !== "application/zip"
  ) {
    return Response.json({ code: "invalidArchive" }, { status: 415, headers });
  }
  try {
    const count = await importArchive(actor, request.body, request.signal);
    return Response.json({ count }, { status: 201, headers });
  } catch (error) {
    if (error instanceof BillingError)
      return Response.json(
        { code: error.reason },
        { status: error.reason === "storageLimit" ? 413 : 403, headers },
      );
    if (error instanceof HouseholdError)
      return Response.json({ code: "forbidden" }, { status: 403, headers });
    if (error instanceof ArchiveError)
      return Response.json(
        { code: error.reason },
        { status: error.reason === "householdNotEmpty" ? 409 : 422, headers },
      );
    console.error("A household archive could not be imported.");
    return Response.json({ code: "unavailable" }, { status: 503, headers });
  }
}

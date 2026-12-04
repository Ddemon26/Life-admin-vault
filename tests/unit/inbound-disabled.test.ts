import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/inbound/route";

vi.mock("@/server/config", () => ({ getRuntimeConfig: () => ({}) }));

it("hides the inbound endpoint until forwarding is configured", async () => {
  expect(
    (
      await POST(
        new Request("http://localhost/api/inbound", { method: "POST" }),
      )
    ).status,
  ).toBe(404);
});

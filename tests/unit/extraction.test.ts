import { afterEach, expect, it, vi } from "vitest";
import { datesIn } from "@/server/extraction/dates";
import { getSuggestions, readFileLayers } from "@/server/extraction/pipeline";
import { extractionSamples } from "../fixtures/extraction-samples";
import { samplePdf } from "../fixtures/sample-pdf";

afterEach(() => vi.unstubAllGlobals());

it("extracts the correct expiry date from the five synthetic PDFs with AI off", async () => {
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  for (const { lines, expiry } of extractionSamples) {
    const { layers, pageCount } = await readFileLayers(
      samplePdf(lines),
      "application/pdf",
      0,
    );
    expect(pageCount).toBe(1);
    expect(layers).toHaveLength(1);
    expect(layers[0].source).toBe("text");
    expect(await getSuggestions({}, layers, [])).toContainEqual(
      expect.objectContaining({
        field: "expiryDate",
        value: expiry,
        source: "rules",
      }),
    );
  }
  expect(network).not.toHaveBeenCalled();
});

it("drops impossible dates and lowers confidence for ambiguous numerical dates", () => {
  expect(datesIn("2030-02-30, 29 Feb 2032, 04/07/2030")).toEqual([
    { value: "2032-02-29", confidence: 0.94 },
    { value: "2030-04-07", confidence: 0.72 },
  ]);
});

it("sends only text to a compatible endpoint and validates its suggestions", async () => {
  const model = vi.fn().mockImplementation(() =>
    Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              suggestions: [
                { field: "person", value: "Alex Sample", confidence: 0.9 },
                { field: "expiryDate", value: "2032-02-31", confidence: 0.9 },
                { field: "category", value: "insurance", confidence: 0.88 },
              ],
            }),
          },
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", model);
  const config = {
    AI_BASE_URL: "http://model.test/v1/",
    AI_MODEL: "demo-model",
    AI_API_KEY: "test-only",
  };
  const text = "Example policy details without a date or names";
  const result = await getSuggestions(
    config,
    [{ text, source: "text" }],
    [{ id: "profile", name: "Alex Sample" }],
  );
  const [endpoint, request] = model.mock.calls[0];
  expect(endpoint).toBe("http://model.test/v1/chat/completions");
  expect(JSON.parse(request.body).messages[1]).toEqual({
    role: "user",
    content: text,
  });
  expect(request.headers.Authorization).toBe("Bearer test-only");
  expect(result).toContainEqual({
    field: "personId",
    value: "profile",
    confidence: 0.9,
    source: "ai",
  });
  expect(result).toContainEqual({
    field: "category",
    value: "insurance",
    confidence: 0.88,
    source: "ai",
  });
  expect(result).not.toContainEqual(
    expect.objectContaining({ field: "expiryDate" }),
  );

  model.mockImplementation(() =>
    Response.json({ choices: [{ message: { content: "invalid JSON" } }] }),
  );
  expect(
    await getSuggestions(
      config,
      [{ text: "Valid until 2032-01-01", source: "text" }],
      [],
    ),
  ).toContainEqual(
    expect.objectContaining({
      field: "expiryDate",
      value: "2032-01-01",
      source: "rules",
    }),
  );
});

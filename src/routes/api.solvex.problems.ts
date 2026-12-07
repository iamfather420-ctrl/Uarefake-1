import { createFileRoute } from "@tanstack/react-router";
import { randomUUID } from "node:crypto";

const MAX_BODY_BYTES = 48 * 1024;
const ALLOWED_ENGINE_HOST = "solvex-kinetic-120-clone.onrender.com";

function cleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.trim();
  return cleaned && cleaned.length <= max ? cleaned : undefined;
}

function cleanList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, maxItems)
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item.length <= maxLength);
}

export const Route = createFileRoute("/api/solvex/problems")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const headers = { "cache-control": "no-store", "content-type": "application/json" };
        const origin = request.headers.get("origin");
        const requestOrigin = new URL(request.url).origin;
        if (!origin || origin !== requestOrigin) {
          return Response.json({ state: "ORIGIN_REJECTED", error: "Same-origin submission required." }, { status: 403, headers });
        }

        if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
          return Response.json({ state: "JSON_REQUIRED", error: "Submit a JSON problem record." }, { status: 415, headers });
        }

        const declaredLength = Number(request.headers.get("content-length") ?? "0");
        if (declaredLength > MAX_BODY_BYTES) {
          return Response.json({ state: "INPUT_TOO_LARGE", error: "Problem submission exceeds the size limit." }, { status: 413, headers });
        }

        let body: Record<string, unknown>;
        try {
          const raw = await request.text();
          if (!raw || new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
            return Response.json({ state: "INVALID_SUBMISSION", error: "A problem description is required." }, { status: 400, headers });
          }
          const parsed: unknown = JSON.parse(raw);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            return Response.json({ state: "INVALID_SUBMISSION", error: "Submission must be a problem object." }, { status: 400, headers });
          }
          body = parsed as Record<string, unknown>;
        } catch {
          return Response.json({ state: "INVALID_JSON", error: "Problem submission is not valid JSON." }, { status: 400, headers });
        }

        const title = cleanText(body.title, 300);
        const description = cleanText(body.description, 12_000);
        const category = cleanText(body.category, 80);
        if (!title || !description) {
          return Response.json({ state: "INVALID_SUBMISSION", error: "Title and problem description are required." }, { status: 400, headers });
        }

        const engineBase = process.env.SOLVEX_KINETIC_API_URL?.trim();
        if (!engineBase) {
          return Response.json({ state: "ENGINE_NOT_CONFIGURED", error: "SOLVEX problem intake is not connected yet." }, { status: 503, headers });
        }

        let engineUrl: URL;
        try {
          engineUrl = new URL(engineBase);
        } catch {
          return Response.json({ state: "ENGINE_CONFIGURATION_INVALID", error: "SOLVEX engine endpoint is invalid." }, { status: 503, headers });
        }
        if (engineUrl.protocol !== "https:" || engineUrl.hostname !== ALLOWED_ENGINE_HOST || engineUrl.username || engineUrl.password) {
          return Response.json({ state: "ENGINE_CONFIGURATION_REJECTED", error: "Configured SOLVEX endpoint is not the approved Kinetic host." }, { status: 503, headers });
        }

        // Each anonymous intake gets its own isolated execution namespace.
        // This does not create a customer account or claim durable tenant storage.
        const payload = {
          title,
          description,
          category: category ?? "unspecified",
          objectives: cleanList(body.objectives, 12, 500),
          constraints: cleanList(body.constraints, 16, 500),
          unknowns: cleanList(body.unknowns, 16, 500),
          desiredOutcomes: cleanList(body.desiredOutcomes, 12, 500),
          tenantId: `intake:${randomUUID()}`,
        };

        try {
          const upstream = await fetch(new URL("/kinetic/problems", engineUrl), {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            body: JSON.stringify(payload),
            cache: "no-store",
            signal: AbortSignal.timeout(90_000),
          });
          const raw = await upstream.text();
          let result: unknown;
          try {
            result = JSON.parse(raw);
          } catch {
            return Response.json({ state: "ENGINE_INVALID_RESPONSE", error: "SOLVEX returned a non-JSON response. No success is being asserted." }, { status: 502, headers });
          }
          if (!upstream.ok) {
            const detail = result && typeof result === "object" && "error" in result && typeof result.error === "string"
              ? result.error.slice(0, 300)
              : "SOLVEX could not process this problem.";
            return Response.json({ state: "ENGINE_REJECTED", error: detail }, { status: upstream.status >= 500 ? 503 : upstream.status, headers });
          }
          return Response.json(result, { status: 200, headers });
        } catch {
          return Response.json({ state: "ENGINE_UNREACHABLE", error: "The SOLVEX engine could not be reached. No result or receipt was created." }, { status: 503, headers });
        }
      },
    },
  },
});

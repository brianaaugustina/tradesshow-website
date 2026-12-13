import type { APIRoute } from "astro";
import { createHash } from "node:crypto";

export const prerender = false;

function result(status: number) {
  return Response.json({ success: status === 200 }, { status });
}

export const POST: APIRoute = async ({ request }) => {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return result(415);
  if (Number(request.headers.get("content-length")) > 10000) return result(413);
  const body = await request.json().catch(() => null);
  if (!body || !["self", "referral"].includes(body.kind)) return result(400);
  if (body.company_website) return result(200);

  function read(field: string, limit: number) {
    const value = body[field];
    if (typeof value !== "string" || value.length > limit) return "";
    return value.trim().replace(/\s+/g, " ");
  }
  const senderName = read("senderName", 100);
  const senderEmail = read("senderEmail", 254);
  const guestName = body.kind === "self" ? senderName : read("guestName", 100);
  const location = read("location", 100);
  const craft = read("craft", 600);
  const portfolio = read("portfolio", 300);
  if (!senderName || !guestName || !location || !craft || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) {
    return result(400);
  }
  if (body.portfolio && !portfolio && String(body.portfolio).trim()) return result(400);

  const apiKey = process.env.LOOPS_API_KEY || import.meta.env.LOOPS_API_KEY;
  if (!apiKey) return result(503);
  const dataVariables = {
    kind: body.kind === "self" ? "Self-introduction" : "Guest suggestion",
    guestName, location, craft, portfolio: portfolio || "Not provided", senderName, senderEmail,
  };
  // Identical retries after a dropped response should reach the inbox only once.
  const key = createHash("sha256").update(JSON.stringify(dataVariables)).digest("hex");
  try {
    const response = await fetch("https://app.loops.so/api/v1/transactional", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + apiKey,
        "Idempotency-Key": "guest-" + key,
      },
      body: JSON.stringify({
        transactionalId: "cmxm4jkf110u30kzndks3k0an",
        email: "briana@thetradesshowpod.com",
        addToAudience: false,
        dataVariables,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok && (await response.json()).success) return result(200);
    console.error("Guest introduction delivery failed", response.status);
  } catch {
    console.error("Guest introduction delivery unavailable");
  }
  return result(502);
};

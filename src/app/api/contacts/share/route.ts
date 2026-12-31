import { IMPORT_MAX_BYTES } from "@/lib/contacts/types";
import { runWithActingContext } from "@/server/auth/acting-context";
import { appOrigin } from "@/server/auth/origin";
import { authenticateSessionActor } from "@/server/auth/session-actor";
import { getContactTransferService } from "@/server/composition";
import { ForbiddenError, NotFoundError } from "@/server/tenancy/errors";

const redirect = (path: string) =>
  new Response(null, { status: 303, headers: { Location: new URL(path, appOrigin()).toString(), "Cache-Control": "no-store" } });

/** Receives content from the installed app's share target. It only ever opens a review screen. */
export async function POST(request: Request) {
  // Share sheets navigate here directly. A form on another website must not.
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response("Forbidden", { status: 403 });
  const actor = await authenticateSessionActor(request);
  if (!actor) return redirect("/sign-in");
  if (Number(request.headers.get("content-length") ?? 0) > IMPORT_MAX_BYTES + 100_000) return redirect("/families");
  const form = await request.formData().catch(() => null);
  if (!form) return redirect("/families");
  const file = form.get("file");
  const text = ["text", "title"].map((k) => form.get(k)).find((v): v is string => typeof v === "string" && v.trim() !== "") ?? "";
  try {
    const upload = file instanceof File && file.size > 0 ? { name: file.name, data: Buffer.from(await file.arrayBuffer()) } : undefined;
    const { reviewPath } = await runWithActingContext(actor, () => getContactTransferService().receiveShare(actor, { file: upload, text }));
    return redirect(reviewPath);
  } catch (error) {
    if (!(error instanceof ForbiddenError || error instanceof NotFoundError)) {
      console.error("Shared contact import failed", error instanceof Error ? error.name : "unknown");
    }
    return redirect("/families");
  }
}

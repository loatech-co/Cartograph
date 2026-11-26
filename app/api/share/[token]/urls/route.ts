import { z } from "zod";
import { CartographError } from "@/shared/errors";
import { fail, ok, readJson } from "@/lib/api/respond";
import { rateLimit } from "@/lib/api/rate-limit";
import { resolveShare } from "@/lib/domain/share";
import { signCaptures } from "@/lib/domain/maps";

const body = z.object({ paths: z.array(z.string().max(500)).min(1).max(50) });

/** Fresh signed URLs for a shared map's captures (EC5.2), limited to that map's folder. */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    rateLimit(`share:${token}`, 60);
    const shared = await resolveShare(token);
    if (!shared) throw new CartographError("NOT_FOUND", { message: "This link no longer works." });
    const { paths } = body.parse(await readJson(req));
    const prefix = `${shared.map.project_id}/`;
    if (paths.some((p) => !p.startsWith(prefix) || p.includes(".."))) throw new CartographError("FORBIDDEN");
    return ok({ urls: await signCaptures(paths) });
  } catch (e) {
    return fail(e);
  }
}

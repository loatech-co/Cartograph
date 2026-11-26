import { ok, readJson, withToken } from "@/lib/api/respond";
import { createProjectFor, listProjectsFor, projectInput } from "@/lib/domain/projects";

export const GET = withToken<object>(async ({ userId }) => ok({ projects: await listProjectsFor(userId) }));

export const POST = withToken<object>(async ({ req, userId }) => {
  const input = projectInput.parse(await readJson(req));
  return ok({ project: await createProjectFor(userId, input) }, 201);
});

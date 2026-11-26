import "server-only";
import { getAdminClient } from "@/lib/supabase/admin";

/** Delete every capture under a prefix ({project}/ or {project}/{map}/) (EC3.7, EC2.2). */
export async function removeCapturePrefix(prefix: string) {
  const bucket = getAdminClient().storage.from("captures");
  const files: string[] = [];
  async function walk(dir: string, depth: number) {
    if (depth > 4) return;
    for (let offset = 0; ; offset += 1000) {
      const { data } = await bucket.list(dir, { limit: 1000, offset });
      if (!data?.length) break;
      for (const item of data) {
        const path = `${dir}/${item.name}`;
        if (item.id) files.push(path);
        else await walk(path, depth + 1);
      }
      if (data.length < 1000) break;
    }
  }
  await walk(prefix.replace(/\/$/, ""), 0);
  for (let i = 0; i < files.length; i += 500) await bucket.remove(files.slice(i, i + 500));
  return files.length;
}

import { commenter, listerCommentaires } from "@/lib/supabase/taches";
import { avecSession, lireCorps } from "../../reponse";

export async function GET(_request: Request, ctx: RouteContext<"/api/tasks/[id]/comments">) {
  const { id } = await ctx.params;
  return avecSession(async (qui) => ({ comments: await listerCommentaires(qui, id) }));
}

export async function POST(request: Request, ctx: RouteContext<"/api/tasks/[id]/comments">) {
  const { id } = await ctx.params;
  return avecSession(async (qui) => ({
    comment: await commenter(qui, id, await lireCorps(request)),
  }), 201);
}

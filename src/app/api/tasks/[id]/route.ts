import { modifierTache, supprimerTache } from "@/lib/supabase/taches";
import { avecSession, lireCorps } from "../reponse";

export async function PATCH(request: Request, ctx: RouteContext<"/api/tasks/[id]">) {
  const { id } = await ctx.params;
  return avecSession(async (qui) => ({
    task: await modifierTache(qui, id, await lireCorps(request)),
  }));
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/tasks/[id]">) {
  const { id } = await ctx.params;
  return avecSession(async (qui) => {
    await supprimerTache(qui, id);
    return { ok: true };
  });
}

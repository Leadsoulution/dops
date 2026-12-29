import { enregistrerDepense, supprimerDepense } from "@/lib/supabase/finance";
import { avecAdmin, lireCorps, lireSaisie, listes, projetDeLaDepense } from "../../reponse";

export async function PATCH(request: Request, ctx: RouteContext<"/api/finance/depenses/[id]">) {
  const { id } = await ctx.params;
  return avecAdmin(async (qui) => {
    const corps = await lireCorps(request);
    await enregistrerDepense({ ...lireSaisie(corps), projetId: await projetDeLaDepense(corps) }, qui.id, { id, remplacer: corps.remplacer === true });
    return listes();
  });
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/finance/depenses/[id]">) {
  const { id } = await ctx.params;
  return avecAdmin(async () => {
    await supprimerDepense(id);
    return listes();
  });
}

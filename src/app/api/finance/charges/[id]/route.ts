import { modifierCharge, supprimerCharge } from "@/lib/supabase/finance";
import type { Base } from "@/lib/finance/profit";
import { avecAdmin, lireBase, lireCorps, lireNom, listes } from "../../reponse";

export async function PATCH(request: Request, ctx: RouteContext<"/api/finance/charges/[id]">) {
  const { id } = await ctx.params;
  return avecAdmin(async () => {
    const corps = await lireCorps(request);
    const champs: { nom?: string; base?: Base; active?: boolean } = {};
    if (corps.nom !== undefined) champs.nom = lireNom(corps.nom);
    if (corps.base !== undefined) champs.base = lireBase(corps.base);
    if (typeof corps.active === "boolean") champs.active = corps.active;
    await modifierCharge(id, champs);
    return listes();
  });
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/finance/charges/[id]">) {
  const { id } = await ctx.params;
  return avecAdmin(async () => {
    await supprimerCharge(id);
    return listes();
  });
}

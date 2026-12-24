import { changerMontant, RefusFinance } from "@/lib/supabase/finance";
import { avecAdmin, lireCorps, lireJour, lireMontant, listes } from "../../../reponse";

export async function POST(request: Request, ctx: RouteContext<"/api/finance/charges/[id]/montant">) {
  const { id } = await ctx.params;
  return avecAdmin(async () => {
    const corps = await lireCorps(request);
    const mode = corps.mode === "depuis" || corps.mode === "historique" ? corps.mode : null;
    if (!mode) throw new RefusFinance("Choisissez a partir de quand le montant s'applique.");
    await changerMontant(
      id,
      lireMontant(corps.montant),
      mode,
      mode === "depuis" ? lireJour(corps.depuis) : undefined
    );
    return listes();
  });
}

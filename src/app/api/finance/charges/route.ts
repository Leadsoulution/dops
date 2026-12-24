import { creerCharge } from "@/lib/supabase/finance";
import { avecAdmin, lireBase, lireCorps, lireMontant, lireNom, listes } from "../reponse";

export async function POST(request: Request) {
  return avecAdmin(async () => {
    const corps = await lireCorps(request);
    const montant =
      corps.montant === null || corps.montant === undefined || corps.montant === ""
        ? null
        : lireMontant(corps.montant);
    await creerCharge(lireNom(corps.nom), lireBase(corps.base), montant);
    return listes();
  });
}

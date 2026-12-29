import { enregistrerDepense } from "@/lib/supabase/finance";
import { avecAdmin, lireCorps, lireSaisie, listes, projetDeLaDepense } from "../reponse";

export async function POST(request: Request) {
  return avecAdmin(async (qui) => {
    const corps = await lireCorps(request);
    await enregistrerDepense({ ...lireSaisie(corps), projetId: await projetDeLaDepense(corps) }, qui.id, { remplacer: corps.remplacer === true });
    return listes();
  });
}

import "server-only";
import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/supabase/auth";
import { isSupabaseServerConfigured } from "@/lib/supabase/server";
import { RefusTache } from "@/lib/supabase/taches";

type Qui = { id: string; role: string; name: string };

/**
 * Le squelette commun des routes de taches : une session est exigee,
 * et une erreur devient une reponse lisible plutot qu'une page blanche.
 * Les taches sont ouvertes a tout compte connecte ; ce que chacun y
 * voit, c'est la couche de donnees qui le decide.
 */
export async function avecSession(
  traiter: (qui: Qui) => Promise<unknown>,
  statutSucces = 200
) {
  if (!isSupabaseServerConfigured) {
    return NextResponse.json({ error: "Supabase non configure." }, { status: 500 });
  }
  const profile = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: "Non connecte." }, { status: 401 });
  }
  try {
    const corps = await traiter({ id: profile.id, role: profile.role, name: profile.name });
    return NextResponse.json(corps, { status: statutSucces });
  } catch (error) {
    if (error instanceof RefusTache) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

export async function lireCorps(request: Request): Promise<Record<string, unknown>> {
  try {
    const corps = await request.json();
    if (corps && typeof corps === "object" && !Array.isArray(corps)) return corps;
  } catch {
    /* corps absent ou illisible */
  }
  throw new RefusTache("JSON invalide.", 400);
}

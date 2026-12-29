import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/supabase/auth";
import { compterCommandesParProjet, creerProjet, listerProjets } from "@/lib/supabase/projets";
import { COULEURS_PROJET, estCouleur, projetsCouverts } from "@/lib/projets";

/**
 * Les projets. Un administrateur les voit tous, avec leur nombre de
 * commandes ; une agente ne recoit que les siens, pour l'etiquette et
 * le filtre de sa liste.
 */
export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) return NextResponse.json({ error: "Non connecte." }, { status: 401 });
  try {
    const tous = await listerProjets();
    if (profile.role !== "Admin") {
      const siens = projetsCouverts(profile.projets, tous);
      return NextResponse.json({ projets: tous.filter((p) => siens.includes(p.id)) });
    }
    return NextResponse.json({ projets: tous, commandes: await compterCommandesParProjet(tous) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile || profile.role !== "Admin") {
    return NextResponse.json({ error: "Reserve aux administrateurs." }, { status: 403 });
  }
  try {
    const body = await request.json().catch(() => ({}));
    const nom = typeof body.nom === "string" ? body.nom.trim() : "";
    if (!nom || nom.length > 60) {
      return NextResponse.json({ error: "Donnez un nom au projet (60 caracteres au plus)." }, { status: 400 });
    }
    const couleur = estCouleur(body.couleur) ? body.couleur : COULEURS_PROJET[0];
    return NextResponse.json({ projet: await creerProjet(nom, couleur) }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 400 }
    );
  }
}

import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/supabase/auth";
import { listerProjets } from "@/lib/supabase/projets";
import { projetOuvert } from "@/lib/supabase/projet-actif";
import { COOKIE_PROJET, projetsCouverts, TOUS_LES_PROJETS } from "@/lib/projets";

/**
 * Le projet choisi a l'entree. GET : les projets proposes a la
 * personne et celui qui est choisi. POST : changer de projet.
 */

async function proposes() {
  const profile = await getSessionProfile();
  if (!profile) return null;
  const tous = (await listerProjets()).filter((p) => p.actif);
  // Affectee au projet central, une agente peut ouvrir chacun des projets.
  const siens = projetsCouverts(profile.projets, tous);
  const projets = profile.role === "Admin" ? tous : tous.filter((p) => siens.includes(p.id));
  return { profile, projets };
}

export async function GET() {
  try {
    const p = await proposes();
    if (!p) return NextResponse.json({ error: "Non connecte." }, { status: 401 });
    const choix = await projetOuvert();
    return NextResponse.json({
      projets: p.projets,
      choix: choix && p.projets.some((x) => x.id === choix) ? choix : null,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const p = await proposes();
    if (!p) return NextResponse.json({ error: "Non connecte." }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const valeur = body.projetId === TOUS_LES_PROJETS ? TOUS_LES_PROJETS : String(body.projetId ?? "");
    if (valeur !== TOUS_LES_PROJETS && !p.projets.some((x) => x.id === valeur)) {
      return NextResponse.json({ error: "Projet inconnu." }, { status: 400 });
    }
    const res = NextResponse.json({ choix: valeur === TOUS_LES_PROJETS ? null : valeur });
    // Cookie de session : le choix se refait a chaque entree dans l'application.
    res.cookies.set(COOKIE_PROJET, valeur, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
    return res;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

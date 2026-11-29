import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/supabase/auth";
import {
  dispatcherNonAffectees,
  getConfigAssignation,
} from "@/lib/supabase/assignation";

/**
 * Applique le reglage enregistre aux commandes sans proprietaire.
 *
 * Le reglage est relu en base, jamais pris dans la requete : on
 * applique ce qui a ete enregistre, pas ce qui est a l'ecran. Un
 * dispatch lance sur un brouillon non sauvegarde serait impossible a
 * refaire a l'identique.
 *
 * `?apercu=1` calcule sans rien ecrire.
 */
export async function POST(request: Request) {
  const profile = await getSessionProfile();
  if (!profile || profile.role !== "Admin") {
    return NextResponse.json(
      { error: "Reserve aux administrateurs." },
      { status: 403 }
    );
  }

  const apercu = new URL(request.url).searchParams.get("apercu") === "1";

  try {
    const config = await getConfigAssignation();
    if (config.mode === "Manuel") {
      return NextResponse.json(
        {
          error:
            "Le mode actif est Manuel : aucune regle a appliquer. Choisissez un mode puis enregistrez.",
        },
        { status: 400 }
      );
    }
    const resultat = await dispatcherNonAffectees(
      config,
      { name: profile.name, id: profile.id },
      { apercu }
    );
    return NextResponse.json({ apercu, mode: config.mode, ...resultat });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

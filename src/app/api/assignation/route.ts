import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/supabase/auth";
import {
  getConfigAssignation,
  saveConfigAssignation,
} from "@/lib/supabase/assignation";

/**
 * Le reglage d'attribution des commandes.
 *
 * Tout le monde lit : l'ecran de confirmation l'affiche. Seul un
 * administrateur ecrit — decider qui recoit quoi n'appartient pas aux
 * agents eux-memes.
 */

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: "Non connecte." }, { status: 401 });
  }
  return NextResponse.json({ config: await getConfigAssignation() });
}

export async function PUT(request: Request) {
  const profile = await getSessionProfile();
  if (!profile || profile.role !== "Admin") {
    return NextResponse.json(
      { error: "Reserve aux administrateurs." },
      { status: 403 }
    );
  }
  try {
    const body = await request.json();
    if (!body?.config || typeof body.config !== "object") {
      return NextResponse.json({ error: "Reglage manquant." }, { status: 400 });
    }
    return NextResponse.json({
      saved: true,
      config: await saveConfigAssignation(body.config),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 400 }
    );
  }
}

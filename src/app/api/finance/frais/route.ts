import { NextResponse, type NextRequest } from "next/server";
import { adminSeulement } from "@/lib/ads/guard";
import { enregistrerFrais } from "@/lib/supabase/finance-reel";

/** Les frais de la Finance, partages par tous les administrateurs. */
export async function POST(request: NextRequest) {
  const garde = await adminSeulement();
  if (garde.refus) return garde.refus;
  try {
    return NextResponse.json({ frais: await enregistrerFrais(await request.json()) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

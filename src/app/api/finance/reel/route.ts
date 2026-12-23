import { NextResponse, type NextRequest } from "next/server";
import { adminSeulement } from "@/lib/ads/guard";
import { lireChiffresReels, lireFrais } from "@/lib/supabase/finance-reel";

/** Les vrais chiffres d'une periode, et les frais a leur appliquer. */
export async function GET(request: NextRequest) {
  const garde = await adminSeulement();
  if (garde.refus) return garde.refus;
  const p = request.nextUrl.searchParams;
  const jour = (v: string | null) =>
    v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
  const instant = (v: string | null) =>
    v && !Number.isNaN(Date.parse(v)) ? v : undefined;
  try {
    const [chiffres, frais] = await Promise.all([
      lireChiffresReels(
        instant(p.get("from")),
        instant(p.get("to")),
        jour(p.get("fromDay")),
        jour(p.get("toDay"))
      ),
      lireFrais(),
    ]);
    return NextResponse.json({ chiffres, frais });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

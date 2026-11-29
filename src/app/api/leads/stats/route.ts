import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/supabase/auth";
import { getSupabaseServerClient, isSupabaseServerConfigured } from "@/lib/supabase/server";
import { porteeCourante } from "@/lib/supabase/portee";

/**
 * Compteurs de l'en-tete.
 *
 * Comptes en base plutot que calcules sur une liste rapatriee :
 * l'en-tete est present sur toutes les pages, et telecharger toutes les
 * commandes pour en compter trois chiffres serait absurde.
 *
 * "Confirmees" reunit Confirme et EXPIDER, comme l'onglet du meme nom :
 * ce sont les commandes acceptees, en route vers le transporteur.
 */
const CONFIRMED = ["Confirme", "EXPIDER"];

export async function GET() {
  const profile = await getSessionProfile();
  if (!profile) {
    return NextResponse.json({ error: "Non connecte." }, { status: 401 });
  }
  if (!isSupabaseServerConfigured) {
    return NextResponse.json({ error: "Supabase non configure." }, { status: 500 });
  }

  try {
    const supabase = getSupabaseServerClient();

    /*
     * Les compteurs suivent la meme cloison que la liste : une agente
     * compte ses commandes, pas celles de l'equipe. Sans cela, l'en-tete
     * annoncerait deux mille commandes a quelqu'un qui n'en voit que
     * trente.
     */
    const portee = await porteeCourante();
    // `head: true` ne ramene que le compte, pas les lignes.
    const compte = () =>
      supabase.from("leads").select("id", { count: "exact", head: true });

    const toutes = compte();
    const acceptees = compte().in("status", CONFIRMED);
    const [total, confirmees] = await Promise.all([
      portee === null ? toutes : toutes.eq("assigned_to", portee),
      portee === null ? acceptees : acceptees.eq("assigned_to", portee),
    ]);

    if (total.error) throw new Error(total.error.message);
    if (confirmees.error) throw new Error(confirmees.error.message);

    const totalCount = total.count ?? 0;
    const confirmedCount = confirmees.count ?? 0;

    return NextResponse.json({
      total: totalCount,
      confirmees: confirmedCount,
      nonConfirmees: totalCount - confirmedCount,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

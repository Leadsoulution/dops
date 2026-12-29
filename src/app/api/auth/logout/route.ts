import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSupabaseAuthClient } from "@/lib/supabase/auth";
import { COOKIE_PROJET } from "@/lib/projets";

/**
 * Deconnexion : Supabase efface les cookies de session, et le projet
 * choisi part avec eux — il se rechoisit a la prochaine entree.
 */
export async function POST() {
  const supabase = await getSupabaseAuthClient();
  await supabase.auth.signOut();
  (await cookies()).delete(COOKIE_PROJET);
  return NextResponse.json({ ok: true });
}

import "server-only";
import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/supabase/auth";
import type { AdPlatform } from "./types";

/** Un jeton publicitaire engage toute l'entreprise : administrateurs seuls. */
export async function adminSeulement() {
  const profile = await getSessionProfile();
  if (!profile) {
    return {
      refus: NextResponse.json({ error: "Non connecte." }, { status: 401 }),
    };
  }
  if (profile.role !== "Admin") {
    return {
      refus: NextResponse.json(
        { error: "Reserve aux administrateurs." },
        { status: 403 }
      ),
    };
  }
  return { profile };
}

export function estPlateforme(v: unknown): v is AdPlatform {
  return v === "meta" || v === "tiktok";
}

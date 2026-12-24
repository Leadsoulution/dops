import type { NextRequest } from "next/server";
import { lireResume } from "@/lib/supabase/finance";
import { estJour } from "@/lib/finance/profit";
import { avecAdmin } from "../reponse";

export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const jour = (k: string) => {
    const v = p.get(k);
    return v && estJour(v) ? v : undefined;
  };
  return avecAdmin(() => lireResume(jour("fromDay"), jour("toDay")));
}

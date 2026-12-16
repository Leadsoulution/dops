import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { adminSeulement, estPlateforme } from "@/lib/ads/guard";
import { authorizeUrl, CALLBACK_PATH, messageErreur } from "@/lib/ads/oauth";
import { poser } from "@/lib/ads/oauth-session";
import { getAdsApp } from "@/lib/supabase/ads-apps";

/** Prepare le depart vers la page de connexion de la plateforme. */
export async function POST(request: NextRequest) {
  const garde = await adminSeulement();
  if (garde.refus) return garde.refus;
  try {
    const { platform } = await request.json();
    if (!estPlateforme(platform)) {
      return NextResponse.json({ error: "Plateforme inconnue." }, { status: 400 });
    }
    const app = await getAdsApp(platform);
    if (!app) {
      return NextResponse.json(
        { error: "Enregistrez d'abord l'App ID et l'App Secret." },
        { status: 400 }
      );
    }
    /*
     * L'adresse vue par le navigateur, et non celle du serveur : derriere
     * l'hebergeur, l'application se croit sur localhost. La plateforme
     * n'accepte de toute facon que les adresses declarees chez elle.
     */
    const origin = request.headers.get("origin");
    if (!origin || !/^https?:\/\//.test(origin)) {
      return NextResponse.json({ error: "Origine inconnue." }, { status: 400 });
    }
    const state = randomBytes(24).toString("hex");
    const redirectUri = `${origin}${CALLBACK_PATH}`;
    const res = NextResponse.json({
      url: authorizeUrl(platform, app.appId, redirectUri, state),
    });
    poser(
      res,
      { etape: "depart", platform, state, redirectUri },
      garde.profile.id,
      origin.startsWith("https:")
    );
    return res;
  } catch (error) {
    return NextResponse.json({ error: messageErreur(error) }, { status: 500 });
  }
}

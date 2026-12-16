import { NextResponse, type NextRequest } from "next/server";
import { adminSeulement } from "@/lib/ads/guard";
import { exchangeCode, messageErreur } from "@/lib/ads/oauth";
import { lire, poser, type Retour } from "@/lib/ads/oauth-session";
import { getAdsApp } from "@/lib/supabase/ads-apps";

/**
 * Le retour de Meta ou de TikTok.
 *
 * Rien n'est branche ici : le jeton attend dans le cookie chiffre que
 * l'administrateur choisisse ses comptes. Les erreurs prennent le meme
 * chemin, plutot que l'adresse de la page, ou n'importe qui pourrait
 * ecrire un faux message.
 */
export async function GET(request: NextRequest) {
  const garde = await adminSeulement();
  if (garde.refus) return garde.refus;

  const depart = lire(request, garde.profile.id);
  const params = request.nextUrl.searchParams;
  if (
    !depart ||
    depart.etape !== "depart" ||
    params.get("state") !== depart.state
  ) {
    // Pas d'adresse de confiance a ce stade : un chemin relatif suffit.
    return new NextResponse(null, {
      status: 303,
      headers: { Location: "/advertising?connexion=1" },
    });
  }

  const { platform, redirectUri } = depart;
  const retour: Retour = { etape: "retour", platform };
  const code = params.get("code") ?? params.get("auth_code");
  if (!code) {
    retour.error =
      params.get("error_description") ?? "Connexion annulee ou refusee.";
  } else {
    try {
      const app = await getAdsApp(platform);
      if (!app) throw new Error("App ID et App Secret introuvables.");
      const jeton = await exchangeCode(platform, app, code, redirectUri);
      retour.token = jeton.token;
      retour.expiresAt = jeton.expiresAt;
    } catch (error) {
      retour.error = messageErreur(error);
    }
  }

  const origin = new URL(redirectUri).origin;
  const res = NextResponse.redirect(`${origin}/advertising?connexion=1`, 303);
  poser(res, retour, garde.profile.id, origin.startsWith("https:"));
  return res;
}

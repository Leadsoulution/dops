import { NextResponse, type NextRequest } from "next/server";
import { adminSeulement } from "@/lib/ads/guard";
import { listChoices, messageErreur } from "@/lib/ads/oauth";
import { effacer, lire } from "@/lib/ads/oauth-session";
import { verifyAdAccount } from "@/lib/ads/sync";
import { connectAdAccount } from "@/lib/supabase/ad-accounts";
import { getAdsApp } from "@/lib/supabase/ads-apps";

/** Le choix des comptes, une fois revenu de Meta ou de TikTok. */

const EXPIREE = "Connexion expiree ou interrompue : recommencez.";

export const maxDuration = 120;

export async function GET(request: NextRequest) {
  const garde = await adminSeulement();
  if (garde.refus) return garde.refus;

  const retour = lire(request, garde.profile.id);
  if (!retour || retour.etape !== "retour") {
    return NextResponse.json({ error: EXPIREE }, { status: 400 });
  }
  const { platform, token } = retour;
  if (!token) {
    const res = NextResponse.json(
      { platform, error: retour.error ?? EXPIREE },
      { status: 400 }
    );
    effacer(res);
    return res;
  }
  try {
    const app = await getAdsApp(platform);
    if (!app) throw new Error("App ID et App Secret introuvables.");
    return NextResponse.json({
      platform,
      accounts: await listChoices(platform, app, token),
    });
  } catch (error) {
    return NextResponse.json(
      { platform, error: messageErreur(error) },
      { status: 400 }
    );
  }
}

export async function POST(request: NextRequest) {
  const garde = await adminSeulement();
  if (garde.refus) return garde.refus;

  const retour = lire(request, garde.profile.id);
  if (!retour || retour.etape !== "retour" || !retour.token) {
    return NextResponse.json({ error: EXPIREE }, { status: 400 });
  }
  const { platform, token, expiresAt } = retour;
  const body = await request.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String) : [];
  if (ids.length === 0) {
    return NextResponse.json(
      { error: "Choisissez au moins un compte." },
      { status: 400 }
    );
  }

  // L'un apres l'autre : un compte refuse n'empeche pas les suivants.
  let connected = 0;
  const failed: string[] = [];
  for (const id of ids) {
    try {
      const info = await verifyAdAccount(platform, id, token);
      await connectAdAccount(platform, info, token, expiresAt);
      connected += 1;
    } catch (error) {
      failed.push(`${id} : ${messageErreur(error)}`);
    }
  }
  const res = NextResponse.json({ connected, failed });
  // Garde tant que tout a echoue : on peut alors reessayer sans repartir.
  if (connected > 0) effacer(res);
  return res;
}

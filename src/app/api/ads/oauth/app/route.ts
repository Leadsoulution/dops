import { NextResponse, type NextRequest } from "next/server";
import { adminSeulement, estPlateforme } from "@/lib/ads/guard";
import { canEncrypt } from "@/lib/ads/crypto";
import { messageErreur } from "@/lib/ads/oauth";
import { listAdsApps, saveAdsApp } from "@/lib/supabase/ads-apps";

/** Les applications Meta et TikTok declarees, sans leur cle secrete. */
export async function GET() {
  const garde = await adminSeulement();
  if (garde.refus) return garde.refus;
  try {
    return NextResponse.json({ apps: await listAdsApps() });
  } catch (error) {
    return NextResponse.json({ error: messageErreur(error) }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const garde = await adminSeulement();
  if (garde.refus) return garde.refus;
  try {
    const body = await request.json();
    const appId = String(body.appId ?? "").trim();
    const secret = String(body.secret ?? "").trim();
    if (!estPlateforme(body.platform)) {
      return NextResponse.json({ error: "Plateforme inconnue." }, { status: 400 });
    }
    if (!/^\d+$/.test(appId)) {
      return NextResponse.json(
        { error: "L'App ID ne contient que des chiffres." },
        { status: 400 }
      );
    }
    if (!secret) {
      return NextResponse.json({ error: "App Secret manquant." }, { status: 400 });
    }
    if (!canEncrypt()) {
      return NextResponse.json(
        { error: "ADS_TOKEN_KEY absente : la cle ne peut pas etre chiffree." },
        { status: 400 }
      );
    }
    await saveAdsApp(body.platform, { appId, secret });
    return NextResponse.json({ apps: await listAdsApps() });
  } catch (error) {
    return NextResponse.json({ error: messageErreur(error) }, { status: 500 });
  }
}

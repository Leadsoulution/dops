import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { decryptToken, encryptToken } from "./crypto";
import type { AdPlatform } from "./types";

/**
 * Ce qui doit survivre a l'aller-retour chez la plateforme.
 *
 * Garde dans un cookie chiffre, illisible par la page et perime en
 * quinze minutes. Il porte l'identifiant de qui a lance la connexion :
 * un autre compte ouvert entre-temps ne peut pas la terminer.
 */

export type Depart = {
  etape: "depart";
  platform: AdPlatform;
  state: string;
  redirectUri: string;
};
export type Retour = {
  etape: "retour";
  platform: AdPlatform;
  token?: string;
  expiresAt?: string;
  error?: string;
};

const NOM = "ads_oauth";
const CHEMIN = "/api/ads/oauth";
const DUREE_S = 15 * 60;

export function poser(
  res: NextResponse,
  valeur: Depart | Retour,
  userId: string,
  secure: boolean
) {
  const contenu = JSON.stringify({
    ...valeur,
    userId,
    exp: Date.now() + DUREE_S * 1000,
  });
  res.cookies.set(NOM, encryptToken(contenu), {
    httpOnly: true,
    secure,
    // "lax" et non "strict" : le retour vient d'un autre site.
    sameSite: "lax",
    path: CHEMIN,
    maxAge: DUREE_S,
  });
}

export function lire(
  req: NextRequest,
  userId: string
): Depart | Retour | null {
  const clair = decryptToken(req.cookies.get(NOM)?.value);
  if (!clair) return null;
  try {
    const v = JSON.parse(clair);
    return v.userId === userId && v.exp > Date.now() ? v : null;
  } catch {
    return null;
  }
}

export function effacer(res: NextResponse) {
  res.cookies.set(NOM, "", { path: CHEMIN, maxAge: 0 });
}

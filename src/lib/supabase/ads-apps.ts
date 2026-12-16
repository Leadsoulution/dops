import "server-only";
import {
  getIntegrationSettings,
  saveIntegrationSettings,
} from "./integrations";
import { decryptToken, encryptToken, tokenHint } from "@/lib/ads/crypto";
import type { AdPlatform } from "@/lib/ads/types";

/**
 * L'application declaree chez Meta et chez TikTok, saisie a l'ecran.
 *
 * Les deux plateformes n'ouvrent leur page de connexion qu'a une
 * application enregistree chez elles : un numero, et une cle secrete.
 * Le numero est public. La cle est chiffree comme les jetons, et n'est
 * jamais rendue au navigateur.
 */

const CLE = "ads-apps";

type Stocke = Record<string, string>;

export type AdsApp = { appId: string; secret: string };
export type AdsAppView = { appId: string; secretHint: string };

async function lire(): Promise<Stocke> {
  return (await getIntegrationSettings<Stocke>(CLE)) as Stocke;
}

function appDe(s: Stocke, platform: AdPlatform): AdsApp | null {
  const appId = s[`${platform}AppId`];
  const secret = decryptToken(s[`${platform}SecretCipher`]);
  return appId && secret ? { appId, secret } : null;
}

export async function getAdsApp(platform: AdPlatform): Promise<AdsApp | null> {
  return appDe(await lire(), platform);
}

export async function listAdsApps(): Promise<
  Record<AdPlatform, AdsAppView | null>
> {
  const s = await lire();
  const vue = (p: AdPlatform) => {
    const a = appDe(s, p);
    return a ? { appId: a.appId, secretHint: tokenHint(a.secret) } : null;
  };
  return { meta: vue("meta"), tiktok: vue("tiktok") };
}

export async function saveAdsApp(
  platform: AdPlatform,
  app: AdsApp
): Promise<void> {
  await saveIntegrationSettings(CLE, {
    ...(await lire()),
    [`${platform}AppId`]: app.appId,
    [`${platform}SecretCipher`]: encryptToken(app.secret),
  });
}

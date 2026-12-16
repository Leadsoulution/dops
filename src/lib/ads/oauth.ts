import "server-only";
import { AdApiError, type AdPlatform } from "./types";
import * as meta from "./meta";
import * as tiktok from "./tiktok";

/**
 * La connexion officielle : on part chez Meta ou TikTok, on accepte,
 * on revient avec un code, et le serveur l'echange contre un jeton.
 *
 * Le mot de passe du compte n'est jamais vu d'ici, et seul le droit de
 * lecture est demande.
 */

export type OAuthApp = { appId: string; secret: string };
export type OAuthToken = { token: string; expiresAt?: string };
/** Un compte que le jeton permet de lire, avant qu'on l'ait choisi. */
export type AccountChoice = { externalId: string; name: string };

export const CALLBACK_PATH = "/api/ads/oauth/callback";

export function authorizeUrl(
  platform: AdPlatform,
  appId: string,
  redirectUri: string,
  state: string
): string {
  const url =
    platform === "meta"
      ? new URL(`https://www.facebook.com/${meta.VERSION}/dialog/oauth`)
      : new URL("https://business-api.tiktok.com/portal/auth");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  if (platform === "meta") {
    url.searchParams.set("client_id", appId);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "ads_read");
  } else {
    url.searchParams.set("app_id", appId);
  }
  return url.toString();
}

export async function exchangeCode(
  platform: AdPlatform,
  app: OAuthApp,
  code: string,
  redirectUri: string
): Promise<OAuthToken> {
  return platform === "meta"
    ? meta.exchangeCode(app, code, redirectUri)
    : tiktok.exchangeCode(app, code);
}

export async function listChoices(
  platform: AdPlatform,
  app: OAuthApp,
  token: string
): Promise<AccountChoice[]> {
  return platform === "meta"
    ? meta.listAccounts(token)
    : tiktok.listAccounts(app, token);
}

/** Le message d'une panne, avec le nom de qui a refuse. */
export function messageErreur(error: unknown): string {
  if (error instanceof AdApiError) {
    return `${error.platform === "meta" ? "Meta" : "TikTok"} a refuse : ${error.message}`;
  }
  return error instanceof Error ? error.message : "Erreur inattendue.";
}

import "server-only";
import {
  AdApiError,
  type AdAccountInfo,
  type AdCampaignInfo,
  type AdInsightRow,
  type AdLevel,
} from "./types";

/**
 * TikTok Business API, en lecture seule.
 *
 * Meme regle que pour Meta : aucune ecriture sur les campagnes. Le seul
 * POST est l'echange du code de connexion, que TikTok impose. Le jeton
 * attendu ne porte que le droit de rapport.
 *
 * Particularite de TikTok : le code HTTP est presque toujours 200, et
 * l'echec se lit dans le champ `code` du corps. Se fier au statut HTTP
 * seul ferait passer une erreur pour un succes vide.
 */

const BASE = "https://business-api.tiktok.com/open_api/v1.3";
const PAGE_SIZE = 200;
const MAX_PAGES = 30;

/** Le code que TikTok renvoie quand on l'interroge trop vite. */
const RATE_LIMIT_CODES = new Set([40100, 50002]);

type TikTokBody<T> = { code?: number; message?: string; data?: T };

async function get<T>(
  path: string,
  token: string,
  params: Record<string, string>
): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return appel<T>(path, url, { headers: { "Access-Token": token } });
}

async function appel<T>(path: string, url: URL, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new AdApiError("TikTok injoignable.", "tiktok");
  }

  const body = (await res.json().catch(() => ({}))) as TikTokBody<T>;
  // 0 est le seul code qui vaut succes chez TikTok.
  if (!res.ok || (body.code ?? 0) !== 0) {
    // Le chemin et le code avec le message : sans eux, "parameter
    // error" ne designe aucune ligne a corriger.
    const details = body.code ? ` (code ${body.code})` : "";
    throw new AdApiError(
      `${path} — ${body.message ?? `TikTok a repondu ${res.status}.`}${details}`,
      "tiktok",
      RATE_LIMIT_CODES.has(body.code ?? 0)
    );
  }
  return (body.data ?? {}) as T;
}

/** TikTok pagine par numero de page, avec le total en retour. */
async function getAll<T>(
  path: string,
  token: string,
  params: Record<string, string>
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const data = await get<{
      list?: T[];
      page_info?: { total_page?: number };
    }>(path, token, { ...params, page: String(page), page_size: String(PAGE_SIZE) });

    out.push(...(data.list ?? []));
    if (page >= (data.page_info?.total_page ?? 1)) break;
  }
  return out;
}

/** Echange le code de retour contre un jeton. */
export async function exchangeCode(
  app: { appId: string; secret: string },
  code: string
): Promise<{ token: string; expiresAt?: string }> {
  const path = "/oauth2/access_token/";
  const data = await appel<{ access_token?: string }>(
    path,
    new URL(`${BASE}${path}`),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app_id: app.appId,
        secret: app.secret,
        auth_code: code,
      }),
    }
  );
  if (!data.access_token) {
    throw new AdApiError("aucun jeton rendu.", "tiktok");
  }
  return { token: data.access_token };
}

/** Tous les comptes annonceurs autorises lors de la connexion. */
export async function listAccounts(
  app: { appId: string; secret: string },
  token: string
): Promise<{ externalId: string; name: string }[]> {
  const data = await get<{
    list?: { advertiser_id: string; advertiser_name?: string }[];
  }>("/oauth2/advertiser/get/", token, {
    app_id: app.appId,
    secret: app.secret,
    access_token: token,
  });
  return (data.list ?? []).map((a) => ({
    externalId: String(a.advertiser_id),
    name: a.advertiser_name ?? String(a.advertiser_id),
  }));
}

export async function getAccount(
  token: string,
  advertiserId: string
): Promise<AdAccountInfo> {
  const data = await get<{
    list?: { advertiser_id: string; advertiser_name?: string; currency?: string; timezone?: string }[];
  }>("/advertiser/info/", token, {
    advertiser_ids: JSON.stringify([advertiserId]),
    fields: JSON.stringify(["advertiser_id", "advertiser_name", "currency", "timezone"]),
  });

  const a = data.list?.[0];
  if (!a) throw new AdApiError("Compte TikTok introuvable.", "tiktok");
  return {
    externalId: a.advertiser_id,
    name: a.advertiser_name ?? advertiserId,
    currency: a.currency ?? "USD",
    timezone: a.timezone,
  };
}

export async function getCampaigns(
  token: string,
  advertiserId: string
): Promise<AdCampaignInfo[]> {
  const rows = await getAll<{
    campaign_id: string;
    campaign_name?: string;
    operation_status?: string;
    secondary_status?: string;
    objective_type?: string;
    create_time?: string;
  }>("/campaign/get/", token, { advertiser_id: advertiserId });

  return rows.map((c) => ({
    externalId: c.campaign_id,
    level: "campaign" as const,
    name: c.campaign_name ?? c.campaign_id,
    // `operation_status` dit ENABLE/DISABLE, `secondary_status` detaille
    // le refus ou la fin de budget. Le second est plus parlant quand il
    // existe.
    status: c.secondary_status ?? c.operation_status,
    objective: c.objective_type,
    startedAt: c.create_time,
  }));
}

/**
 * Les groupes d'annonces, rattaches a leur campagne.
 *
 * TikTok les nomme "ad groups" la ou Meta dit "ad sets" : c'est le
 * meme etage, celui du ciblage et du budget.
 */
export async function getAdSets(
  token: string,
  advertiserId: string
): Promise<AdCampaignInfo[]> {
  const rows = await getAll<{
    adgroup_id: string;
    adgroup_name?: string;
    campaign_id?: string;
    operation_status?: string;
    secondary_status?: string;
    create_time?: string;
  }>("/adgroup/get/", token, { advertiser_id: advertiserId });

  return rows.map((a) => ({
    externalId: a.adgroup_id,
    level: "adset" as const,
    parentExternalId: a.campaign_id,
    name: a.adgroup_name ?? a.adgroup_id,
    status: a.secondary_status ?? a.operation_status,
    startedAt: a.create_time,
  }));
}

/** Les publicites, rattachees a leur groupe. */
export async function getAds(
  token: string,
  advertiserId: string
): Promise<AdCampaignInfo[]> {
  const rows = await getAll<{
    ad_id: string;
    ad_name?: string;
    adgroup_id?: string;
    operation_status?: string;
    secondary_status?: string;
    create_time?: string;
  }>("/ad/get/", token, { advertiser_id: advertiserId });

  return rows.map((a) => ({
    externalId: a.ad_id,
    level: "ad" as const,
    parentExternalId: a.adgroup_id,
    name: a.ad_name ?? a.ad_id,
    status: a.secondary_status ?? a.operation_status,
    startedAt: a.create_time,
  }));
}

/**
 * Les depenses jour par jour, a l'etage demande.
 *
 * `stat_time_day` dans les dimensions est ce qui decoupe par journee :
 * sans lui, TikTok renvoie un total sur la periode, et resynchroniser
 * une semaine ecraserait sept jours par un seul chiffre.
 */
const NIVEAUX: Record<AdLevel, { dataLevel: string; dimension: string }> = {
  campaign: { dataLevel: "AUCTION_CAMPAIGN", dimension: "campaign_id" },
  adset: { dataLevel: "AUCTION_ADGROUP", dimension: "adgroup_id" },
  ad: { dataLevel: "AUCTION_AD", dimension: "ad_id" },
};

export async function getInsights(
  token: string,
  advertiserId: string,
  since: string,
  until: string,
  level: AdLevel = "campaign"
): Promise<AdInsightRow[]> {
  const { dataLevel, dimension } = NIVEAUX[level];
  const rows = await getAll<{
    dimensions?: Record<string, string | undefined>;
    metrics?: Record<string, string | number>;
  }>("/report/integrated/get/", token, {
    advertiser_id: advertiserId,
    report_type: "BASIC",
    data_level: dataLevel,
    dimensions: JSON.stringify([dimension, "stat_time_day"]),
    metrics: JSON.stringify(["spend", "impressions", "clicks", "conversion"]),
    start_date: since,
    end_date: until,
  });

  return rows
    .filter((r) => r.dimensions?.[dimension] && r.dimensions?.stat_time_day)
    .map((r) => ({
      campaignExternalId: r.dimensions![dimension]!,
      level,
      // TikTok rend "2026-09-21 00:00:00" : seule la date nous interesse.
      day: r.dimensions!.stat_time_day!.slice(0, 10),
      spend: Number(r.metrics?.spend ?? 0),
      impressions: Number(r.metrics?.impressions ?? 0),
      clicks: Number(r.metrics?.clicks ?? 0),
      conversions: Number(r.metrics?.conversion ?? 0),
    }));
}

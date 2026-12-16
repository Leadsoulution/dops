import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

let profil: { id: string; role: string } | null = { id: "u1", role: "Admin" };
vi.mock("@/lib/supabase/auth", () => ({
  getSessionProfile: () => Promise.resolve(profil),
}));
vi.mock("@/lib/supabase/ads-apps", () => ({
  getAdsApp: () => Promise.resolve({ appId: "42", secret: "cle-app" }),
}));
const connect = vi.fn();
vi.mock("@/lib/supabase/ad-accounts", () => ({
  connectAdAccount: (...a: unknown[]) => connect(...a),
  adAccountToken: vi.fn(),
  markSynced: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: vi.fn() }));

import { authorizeUrl } from "./oauth";
import { lire, poser } from "./oauth-session";
import { POST as start } from "@/app/api/ads/oauth/start/route";
import { GET as callback } from "@/app/api/ads/oauth/callback/route";
import {
  GET as choix,
  POST as brancher,
} from "@/app/api/ads/oauth/choix/route";

const SITE = "https://boutique.test";
const reseau = vi.fn();

const json = (body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
const cookieDe = (res: Response) =>
  (res as NextResponse).cookies.get("ads_oauth")!.value;
const req = (chemin: string, cookie?: string, body?: unknown) =>
  // L'hebergeur presente l'application sur localhost : l'adresse du
  // retour ne doit pas en venir.
  new NextRequest(`http://localhost:3000${chemin}`, {
    method: body ? "POST" : "GET",
    headers: {
      origin: SITE,
      ...(cookie ? { cookie: `ads_oauth=${cookie}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

beforeEach(() => {
  process.env.ADS_TOKEN_KEY = "une-cle-de-test-assez-longue";
  profil = { id: "u1", role: "Admin" };
  connect.mockReset();
  reseau.mockReset();
  vi.stubGlobal("fetch", reseau);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function partir(platform: string) {
  const res = await start(req("/api/ads/oauth/start", undefined, { platform }));
  const url = new URL((await res.json()).url);
  return { url, state: url.searchParams.get("state")!, cookie: cookieDe(res) };
}

describe("connexion officielle", () => {
  it("demande a Meta la seule lecture, avec l'adresse publique", async () => {
    const { url } = await partir("meta");
    expect(url.hostname).toBe("www.facebook.com");
    expect(url.searchParams.get("scope")).toBe("ads_read");
    expect(url.searchParams.get("redirect_uri")).toBe(
      `${SITE}/api/ads/oauth/callback`
    );
    expect(url.toString()).not.toContain("cle-app");
    expect(authorizeUrl("tiktok", "42", "r", "s")).toBe(
      "https://business-api.tiktok.com/portal/auth?redirect_uri=r&state=s&app_id=42"
    );
  });

  it("va jusqu'au branchement de plusieurs comptes Meta", async () => {
    const d = await partir("meta");
    reseau
      .mockReturnValueOnce(json({ access_token: "court" }))
      .mockReturnValueOnce(json({ access_token: "long", expires_in: 5184000 }));
    const retour = await callback(
      req(`/api/ads/oauth/callback?code=abc&state=${d.state}`, d.cookie)
    );
    expect(retour.headers.get("location")).toBe(`${SITE}/advertising?connexion=1`);
    const echange = new URL(reseau.mock.calls[1][0]).searchParams;
    expect(echange.get("grant_type")).toBe("fb_exchange_token");
    expect(echange.get("fb_exchange_token")).toBe("court");

    const cookie = cookieDe(retour);
    expect(cookie).not.toContain("long");

    reseau.mockReturnValueOnce(
      json({ data: [{ id: "act_1", name: "Un" }, { id: "act_2", name: "Deux" }] })
    );
    const liste = await (await choix(req("/api/ads/oauth/choix", cookie))).json();
    expect(liste.accounts).toHaveLength(2);
    expect(JSON.stringify(liste)).not.toContain("long");

    reseau.mockImplementation(() => json({ name: "X", currency: "USD" }));
    const fin = await (
      await brancher(
        req("/api/ads/oauth/choix", cookie, { ids: ["act_1", "act_2"] })
      )
    ).json();
    expect(fin).toEqual({ connected: 2, failed: [] });
    expect(connect.mock.calls.map((c) => [c[0], c[1].externalId, c[2]])).toEqual([
      ["meta", "act_1", "long"],
      ["meta", "act_2", "long"],
    ]);
    expect(new Date(connect.mock.calls[0][3]).getTime()).toBeGreaterThan(Date.now());
  });

  it("echange le code de TikTok", async () => {
    const d = await partir("tiktok");
    reseau.mockReturnValueOnce(json({ code: 0, data: { access_token: "tk" } }));
    const retour = await callback(
      req(`/api/ads/oauth/callback?auth_code=abc&state=${d.state}`, d.cookie)
    );
    const [url, init] = reseau.mock.calls[0];
    expect(String(url)).toContain("/v1.3/oauth2/access_token/");
    expect(JSON.parse(init.body)).toEqual({
      app_id: "42",
      secret: "cle-app",
      auth_code: "abc",
    });
    reseau.mockReturnValueOnce(
      json({ code: 0, data: { list: [{ advertiser_id: "7", advertiser_name: "TT" }] } })
    );
    const liste = await (
      await choix(req("/api/ads/oauth/choix", cookieDe(retour)))
    ).json();
    expect(liste).toEqual({
      platform: "tiktok",
      accounts: [{ externalId: "7", name: "TT" }],
    });
  });

  it("refuse un retour que personne n'a demande", async () => {
    const d = await partir("meta");
    const faux = await callback(
      req("/api/ads/oauth/callback?code=abc&state=autre", d.cookie)
    );
    expect(faux.headers.get("location")).toBe("/advertising?connexion=1");
    expect(reseau).not.toHaveBeenCalled();
  });

  it("rapporte un refus sans brancher de compte", async () => {
    const d = await partir("meta");
    const retour = await callback(
      req(`/api/ads/oauth/callback?error=access_denied&state=${d.state}`, d.cookie)
    );
    const res = await choix(req("/api/ads/oauth/choix", cookieDe(retour)));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/annulee/);
  });

  it("ne rend la session ni a un autre, ni apres quinze minutes", () => {
    const res = NextResponse.json({});
    poser(res, { etape: "retour", platform: "meta", token: "t" }, "u1", true);
    const r = req("/", cookieDe(res));
    expect(lire(r, "u1")).toMatchObject({ token: "t" });
    expect(lire(r, "u2")).toBeNull();
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 16 * 60_000);
    expect(lire(r, "u1")).toBeNull();
  });

  it("reste fermee aux agents", async () => {
    profil = { id: "u2", role: "Agent" };
    const res = await start(
      req("/api/ads/oauth/start", undefined, { platform: "meta" })
    );
    expect(res.status).toBe(403);
  });
});

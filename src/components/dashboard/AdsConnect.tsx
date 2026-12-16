"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, Copy, KeyRound, Loader2, Plug } from "lucide-react";
import type { AdsAppView } from "@/lib/supabase/ads-apps";

/**
 * Brancher un compte publicitaire sans quitter l'application.
 *
 * Le chemin normal est le bouton : on part chez Meta ou TikTok, on
 * accepte, et on choisit ses comptes au retour. Il suppose une
 * application declaree chez eux, dont les deux codes se saisissent ici
 * une seule fois. Coller un jeton a la main reste possible.
 */

type Platform = "meta" | "tiktok";
type Apps = Record<Platform, AdsAppView | null>;

const CHAMP =
  "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-[12.5px] text-gray-700 placeholder:text-gray-400 focus:border-blue-400 focus:outline-none sm:flex-1";
const NOIR =
  "flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-gray-900 px-3.5 py-2 text-[12.5px] font-medium text-white hover:bg-gray-800 disabled:opacity-40";
const LIEN = "text-[12px] font-medium text-gray-500 underline hover:text-gray-700";

const TEXTES = {
  meta: {
    nom: "Facebook",
    portail: "https://developers.facebook.com/apps/",
    ou: "Meta for Developers > votre application > Facebook Login > Settings > Valid OAuth Redirect URIs",
    idLabel: "Identifiant du compte publicitaire (act_123...)",
  },
  tiktok: {
    nom: "TikTok",
    portail: "https://business-api.tiktok.com/portal/",
    ou: "TikTok for Business Developers > My Apps > votre application > Advertiser Redirect URL",
    idLabel: "Identifiant annonceur (advertiser_id)",
  },
} as const;

async function appeler<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(
    url,
    body === undefined
      ? undefined
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Demande refusee.");
  return data as T;
}

const texteDe = (err: unknown) =>
  err instanceof Error ? err.message : "Erreur inattendue.";

function Erreur({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

export default function AdsConnect({
  platform,
  onConnected,
}: {
  platform: Platform;
  onConnected: () => void;
}) {
  const t = TEXTES[platform];
  const [apps, setApps] = useState<Apps | null>(null);
  const [panneau, setPanneau] = useState<"app" | "jeton" | null>(null);
  const [appId, setAppId] = useState("");
  const [secret, setSecret] = useState("");
  const [externalId, setExternalId] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [copie, setCopie] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    appeler<{ apps: Apps }>("/api/ads/oauth/app")
      .then((d) => !cancelled && setApps(d.apps))
      .catch((err) => !cancelled && setError(texteDe(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  const app = apps?.[platform] ?? null;
  // Sans application declaree, le bouton ne menerait nulle part : on
  // montre d'office ce qu'il reste a remplir.
  const reglage = panneau === "app" || (apps !== null && !app && panneau === null);

  async function agir(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(texteDe(err));
    } finally {
      setBusy(false);
    }
  }

  const partir = () =>
    agir(async () => {
      const { url } = await appeler<{ url: string }>("/api/ads/oauth/start", {
        platform,
      });
      window.location.assign(url);
    });

  const enregistrerApp = () =>
    agir(async () => {
      const d = await appeler<{ apps: Apps }>("/api/ads/oauth/app", {
        platform,
        appId,
        secret,
      });
      setApps(d.apps);
      setAppId("");
      setSecret("");
      setPanneau(null);
    });

  const collerJeton = () =>
    agir(async () => {
      await appeler("/api/ads/accounts", { platform, externalId, token });
      setExternalId("");
      setToken("");
      setPanneau(null);
      onConnected();
    });

  // L'adresse n'est connue que du navigateur, et ce bloc n'apparait
  // qu'apres une reponse du serveur : `window` y existe toujours.
  const adresse =
    reglage && typeof window !== "undefined"
      ? `${window.location.origin}/api/ads/oauth/callback`
      : "";

  return (
    <div className="space-y-3 border-t border-gray-100 px-4 py-3">
      {error && <Erreur>{error}</Erreur>}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          onClick={() => void partir()}
          disabled={busy || !app}
          className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-[13px] font-medium text-white disabled:opacity-40 ${
            platform === "meta"
              ? "bg-[#1877F2] hover:bg-[#1466d1]"
              : "bg-black hover:bg-gray-800"
          }`}
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plug className="h-4 w-4" />
          )}
          Connecter avec {t.nom}
        </button>
        {app && (
          <button
            onClick={() => setPanneau(panneau === "app" ? null : "app")}
            className={LIEN}
          >
            Reglage de l&apos;application
          </button>
        )}
        <button
          onClick={() => setPanneau(panneau === "jeton" ? null : "jeton")}
          className={LIEN}
        >
          Coller un jeton a la main
        </button>
      </div>
      <p className="text-[12px] text-gray-500">
        Vous pouvez brancher plusieurs comptes : cochez-les au retour de{" "}
        {t.nom}, ou recommencez avec un autre profil {t.nom}.
      </p>

      {reglage && (
        <div className="space-y-2.5 rounded-lg border border-gray-200 bg-gray-50 p-3">
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-gray-800">
            <KeyRound className="h-3.5 w-3.5 text-gray-400" />
            A faire une seule fois
          </p>
          <p className="text-[12px] text-gray-600">
            1. Creez une application sur{" "}
            <a
              href={t.portail}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-blue-600 underline"
            >
              {t.portail.replace("https://", "")}
            </a>
          </p>
          <p className="text-[12px] text-gray-600">
            2. Collez cette adresse dans : {t.ou}
          </p>
          <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2">
            <code className="min-w-0 flex-1 break-all text-[12px] text-gray-800">
              {adresse}
            </code>
            <button
              type="button"
              title="Copier l'adresse"
              aria-label="Copier l'adresse"
              onClick={() =>
                void navigator.clipboard
                  .writeText(adresse)
                  .then(() => setCopie(true))
                  .catch(() => setCopie(false))
              }
              className={copie ? "text-emerald-600" : "text-gray-400 hover:text-gray-600"}
            >
              {copie ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <p className="text-[12px] text-gray-600">
            3. Copiez ici les deux codes de l&apos;application
            {app && ` (en place : ${app.appId}, secret ${app.secretHint})`}.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={appId}
              onChange={(e) => setAppId(e.target.value)}
              inputMode="numeric"
              placeholder="App ID"
              className={CHAMP}
            />
            <input
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              type="password"
              autoComplete="new-password"
              placeholder="App Secret"
              className={CHAMP}
            />
            <button
              onClick={() => void enregistrerApp()}
              disabled={busy || !appId.trim() || !secret.trim()}
              className={NOIR}
            >
              Enregistrer
            </button>
          </div>
        </div>
      )}

      {panneau === "jeton" && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={externalId}
            onChange={(e) => setExternalId(e.target.value)}
            placeholder={t.idLabel}
            className={CHAMP}
          />
          <input
            value={token}
            onChange={(e) => setToken(e.target.value)}
            type="password"
            autoComplete="new-password"
            placeholder={`Jeton de lecture ${platform === "meta" ? "Meta" : "TikTok"}`}
            className={CHAMP}
          />
          <button
            onClick={() => void collerJeton()}
            disabled={busy || !externalId.trim() || !token.trim()}
            className={NOIR}
          >
            Connecter
          </button>
        </div>
      )}
    </div>
  );
}

type Choix = { externalId: string; name: string };

/**
 * Le choix des comptes, au retour de Meta ou de TikTok.
 *
 * `dejaBranches` sert a les reconnaitre : les recocher renouvelle leur
 * acces sans creer de doublon.
 */
export function AdsAccountPicker({
  dejaBranches,
  onPlatform,
  onClose,
  onConnected,
}: {
  dejaBranches: string[];
  onClose: () => void;
  /**
   * Appele des l'ouverture, et non a la fin : la page doit deja etre sur
   * le bon onglet quand elle relit ses chiffres.
   */
  onPlatform: (platform: Platform) => void;
  onConnected: () => void;
}) {
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [comptes, setComptes] = useState<Choix[] | null>(null);
  const [coches, setCoches] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    appeler<{ platform: Platform; accounts: Choix[] }>("/api/ads/oauth/choix")
      .then((d) => {
        if (cancelled) return;
        setPlatform(d.platform);
        onPlatform(d.platform);
        setComptes(d.accounts);
        // Un seul compte : rien a choisir, il est deja coche.
        if (d.accounts.length === 1) {
          setCoches(new Set([d.accounts[0].externalId]));
        }
      })
      .catch((err) => !cancelled && setError(texteDe(err)));
    return () => {
      cancelled = true;
    };
  }, [onPlatform]);

  function basculer(id: string) {
    setCoches((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function brancher() {
    if (!platform) return;
    setBusy(true);
    setError(null);
    try {
      const d = await appeler<{ connected: number; failed: string[] }>(
        "/api/ads/oauth/choix",
        { ids: [...coches] }
      );
      if (d.connected > 0) onConnected();
      if (d.failed.length > 0) {
        setError(d.failed.join(" - "));
        if (d.connected > 0) setComptes(null);
      } else {
        onClose();
      }
    } catch (err) {
      setError(texteDe(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choisir les comptes publicitaires"
        className="flex max-h-[85vh] w-full max-w-md flex-col rounded-xl bg-white shadow-xl"
      >
        <div className="border-b border-gray-100 px-5 py-4">
          <p className="text-[15px] font-semibold text-gray-900">
            Choisir les comptes publicitaires
          </p>
          <p className="text-[12.5px] text-gray-500">
            Cochez un ou plusieurs comptes a suivre.
          </p>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {error && <Erreur>{error}</Erreur>}
          {!comptes && !error && (
            <p className="flex items-center gap-2 py-6 text-[13px] text-gray-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Lecture de vos comptes...
            </p>
          )}
          {comptes?.length === 0 && (
            <p className="py-6 text-[13px] text-gray-500">
              Ce profil n&apos;a acces a aucun compte publicitaire.
            </p>
          )}
          {comptes?.map((c) => (
            <label
              key={c.externalId}
              className="flex cursor-pointer items-center gap-3 rounded-lg border border-gray-200 px-3 py-2.5 hover:bg-gray-50"
            >
              <input
                type="checkbox"
                checked={coches.has(c.externalId)}
                onChange={() => basculer(c.externalId)}
                className="h-4 w-4 shrink-0 rounded border-gray-300"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-gray-800">
                  {c.name}
                </span>
                <span className="block font-mono text-[11.5px] text-gray-400">
                  {c.externalId}
                </span>
              </span>
              {dejaBranches.includes(c.externalId) && (
                <span className="shrink-0 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  Deja branche
                </span>
              )}
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2 border-t border-gray-100 px-5 py-3">
          <button
            onClick={onClose}
            disabled={busy}
            className="rounded-lg border border-gray-300 px-3.5 py-2 text-[12.5px] font-medium text-gray-700 hover:bg-gray-50"
          >
            Fermer
          </button>
          {comptes && comptes.length > 0 && (
            <button
              onClick={() => void brancher()}
              disabled={busy || coches.size === 0}
              className={NOIR}
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Connecter ({coches.size})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

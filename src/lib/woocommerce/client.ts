/**
 * Client WooCommerce (REST API v3).
 *
 * L'authentification se fait en Basic HTTP avec la cle client et la cle
 * secrete. WooCommerce accepte aussi ces cles en parametres d'URL, ce
 * qu'on evite : elles finiraient dans les journaux du serveur web.
 *
 * Les identifiants sont lus ici et ne quittent jamais le serveur.
 */

import { getIntegrationSettings } from "@/lib/supabase/integrations";
import { lireBascule, type Bascule } from "@/lib/projets";

export class WooCommerceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WooCommerceError";
  }
}

export type WooProduct = {
  id: number;
  name: string;
  sku: string;
  price: string;
  stock_quantity: number | null;
  images?: { src: string }[];
  type?: string;
  status?: string;
};

export type WooLineItem = {
  product_id: number;
  variation_id?: number;
  name: string;
  sku?: string;
  quantity: number;
  total: string;
};

export type WooOrder = {
  id: number;
  number: string;
  status: string;
  date_created: string;
  /** La meme date en temps universel, sans fuseau ecrit. */
  date_created_gmt?: string;
  total: string;
  billing: {
    first_name?: string;
    last_name?: string;
    phone?: string;
    address_1?: string;
    city?: string;
  };
  shipping?: {
    address_1?: string;
    city?: string;
  };
  line_items: WooLineItem[];
  /**
   * Champs libres de la commande. WooCommerce y range l'origine du
   * trafic depuis la version 8.5 : c'est ce que sa colonne "Origin"
   * affiche, et la seule trace de la plateforme qui a amene le client.
   */
  meta_data?: { key: string; value: unknown }[];
};

export type WooCredentials = {
  url?: string;
  key?: string;
  secret?: string;
};

/**
 * Une boutique branchee.
 *
 * `id` est son nom de domaine : stable, lisible dans une liste, et
 * deja porte par chaque commande importee. Un identifiant invente
 * aurait demande une table de correspondance pour savoir d'ou venait
 * la commande 2085.
 */
export type WooStore = {
  id: string;
  name: string;
  url: string;
  key: string;
  secret: string;
  /** Le projet ou entrent ses commandes. Absent : le projet par defaut. */
  projetId?: string;
  /** Un autre projet pour ses commandes a partir d'un jour donne. */
  bascule?: Bascule;
};

type StoreStocke = {
  name?: string;
  url?: string;
  key?: string;
  secret?: string;
  projetId?: string;
  bascule?: unknown;
};

/** Le domaine, qui sert d'identifiant. */
export function storeId(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  }
}

/**
 * Les boutiques branchees, dans l'ordre ou elles ont ete ajoutees.
 *
 * L'ancien reglage ne connaissait qu'une boutique, posee a plat dans
 * `{url, key, secret}`. Il est relu tel quel et compte pour la
 * premiere : une installation deja en service ne doit rien resaisir
 * pour que la suivante s'ajoute a cote.
 */
export async function getWooStores(): Promise<WooStore[]> {
  const stored = await getIntegrationSettings<Record<string, unknown>>(
    "woocommerce"
  );

  const brut: StoreStocke[] = Array.isArray(stored.stores)
    ? (stored.stores as StoreStocke[])
    : [];

  // Forme d'avant, ou variables d'environnement : une seule boutique.
  if (brut.length === 0) {
    const seule = await getWooCredentials();
    if (!seule.url || !seule.key || !seule.secret) return [];
    return [
      {
        id: storeId(seule.url),
        name: storeId(seule.url),
        url: seule.url,
        key: seule.key,
        secret: seule.secret,
      },
    ];
  }

  return brut
    .filter((b) => b.url && b.key && b.secret)
    .map((b) => {
      const url = String(b.url).replace(/\/+$/, "");
      return {
        id: storeId(url),
        name: b.name?.trim() || storeId(url),
        url,
        key: String(b.key),
        secret: String(b.secret),
        projetId: typeof b.projetId === "string" ? b.projetId : undefined,
        bascule: lireBascule(b.bascule),
      };
    });
}

/**
 * Identifiants de la boutique.
 *
 * Ceux saisis dans l'application priment sur les variables
 * d'environnement : c'est la seule facon pour l'utilisateur de changer de
 * boutique sans acces au serveur. Les variables restent un secours, et
 * servent au premier demarrage.
 */
export async function getWooCredentials(): Promise<WooCredentials> {
  const stored = await getIntegrationSettings<{
    url: string;
    key: string;
    secret: string;
  }>("woocommerce");

  const url = (stored.url || process.env.WOOCOMMERCE_URL || "").replace(/\/+$/, "");
  return {
    url: url || undefined,
    key: stored.key || process.env.WOOCOMMERCE_CONSUMER_KEY,
    secret: stored.secret || process.env.WOOCOMMERCE_CONSUMER_SECRET,
  };
}

export async function isWooConfigured(): Promise<boolean> {
  const { url, key, secret } = await getWooCredentials();
  return Boolean(url && key && secret);
}

async function wooRequest<T>(
  store: WooStore,
  path: string,
  query: Record<string, string | number> = {}
): Promise<T> {
  const { url, key, secret } = store;

  const target = new URL(`${url}/wp-json/wc/v3${path}`);
  for (const [name, value] of Object.entries(query)) {
    target.searchParams.set(name, String(value));
  }

  let res: Response;
  try {
    res = await fetch(target, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`,
        Accept: "application/json",
      },
      // La boutique repond parfois lentement sur un gros catalogue.
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new WooCommerceError(
      "Impossible de joindre la boutique WooCommerce (adresse injoignable ou trop lente)."
    );
  }

  if (res.status === 401) {
    throw new WooCommerceError(
      "Cles WooCommerce refusees. Verifiez la cle client et la cle secrete, et que la cle a les droits Lecture/Ecriture."
    );
  }
  if (res.status === 404) {
    throw new WooCommerceError(
      "API WooCommerce introuvable a cette adresse. Verifiez l'adresse de la boutique et que les permaliens WordPress ne sont pas en mode simple."
    );
  }
  if (!res.ok) {
    // WooCommerce decrit ses erreurs en JSON ; le texte brut si ce n'en
    // est pas (page d'erreur du serveur, pare-feu).
    let detail = "";
    try {
      const body = await res.json();
      detail = body?.message ?? "";
    } catch {
      detail = "";
    }
    throw new WooCommerceError(
      detail || `La boutique a repondu ${res.status}.`
    );
  }

  return (await res.json()) as T;
}

/**
 * Tous les produits de la boutique, page apres page.
 *
 * WooCommerce plafonne a 100 par page et ne dit pas combien il en reste :
 * on avance jusqu'a une page incomplete.
 */
export async function listAllProducts(
  store: WooStore
): Promise<WooProduct[]> {
  const all: WooProduct[] = [];
  const perPage = 100;
  for (let page = 1; page <= 50; page++) {
    const batch = await wooRequest<WooProduct[]>(store, "/products", {
      per_page: perPage,
      page,
      status: "publish",
    });
    all.push(...batch);
    if (batch.length < perPage) break;
  }
  return all;
}

export async function listRecentOrders(
  store: WooStore,
  after?: string
): Promise<WooOrder[]> {
  return wooRequest<WooOrder[]>(store, "/orders", {
    per_page: 50,
    orderby: "date",
    order: "desc",
    ...(after ? { after } : {}),
  });
}

/** Verifie que les identifiants ouvrent bien la boutique. */
export async function checkConnection(
  store: WooStore
): Promise<{ products: number }> {
  const probe = await wooRequest<WooProduct[]>(store, "/products", {
    per_page: 1,
  });
  return { products: Array.isArray(probe) ? probe.length : 0 };
}

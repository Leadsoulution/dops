import "server-only";
import { getSupabaseServerClient } from "./server";
import { fetchAll } from "./page";
import { getIntegrationSettings, saveIntegrationSettings } from "./integrations";
import {
  chiffresReels,
  relireFrais,
  type ChiffresReels,
  type FraisFinance,
  type LigneCommande,
} from "@/lib/finance/reel";

/**
 * Les commandes et la depense publicitaire d'une periode.
 *
 * Les commandes sont prises a leur date d'arrivee, la depense a ses
 * jours de diffusion : une vente se rattache a la publicite qui l'a
 * amenee, pas au jour ou le livreur l'a remise.
 */
export async function lireChiffresReels(
  from?: string,
  to?: string,
  fromDay?: string,
  toDay?: string
): Promise<ChiffresReels> {
  const supabase = getSupabaseServerClient();
  const [lignes, pub] = await Promise.all([
    fetchAll<LigneCommande>(() => {
      let q = supabase
        .from("leads")
        .select("status,amount,tracking_number,delivery_status_code")
        .order("id", { ascending: true });
      if (from) q = q.gte("created_at", from);
      if (to) q = q.lte("created_at", to);
      return q;
    }),
    // L'etage des campagnes seul : les ensembles et les publicites
    // decrivent la meme depense, les ajouter la compterait trois fois.
    fetchAll<{ spend_mad: number | string }>(() => {
      let q = supabase
        .from("ad_insights_daily")
        .select("spend_mad")
        .eq("level", "campaign")
        .order("id", { ascending: true });
      if (fromDay) q = q.gte("day", fromDay);
      if (toDay) q = q.lte("day", toDay);
      return q;
    }),
  ]);
  return chiffresReels(
    lignes,
    pub.reduce((s, l) => s + Number(l.spend_mad ?? 0), 0)
  );
}

const CLE = "finance-frais";

export async function lireFrais(): Promise<FraisFinance> {
  return relireFrais(await getIntegrationSettings(CLE));
}

export async function enregistrerFrais(lu: unknown): Promise<FraisFinance> {
  const frais = relireFrais(lu);
  await saveIntegrationSettings(CLE, frais);
  return frais;
}

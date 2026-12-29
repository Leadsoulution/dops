import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/supabase/auth";
import { saveIntegrationSettings } from "@/lib/supabase/integrations";
import { listerProjetsCaches } from "@/lib/supabase/projets";
import { getWebFormsSettings, setWebFormsProjet } from "@/lib/supabase/web-forms-settings";
import { getWooStores } from "@/lib/woocommerce/client";
import { projetDeLaSource, projetParDefaut } from "@/lib/projets";

/**
 * Les sources de commandes et leur projet : chaque boutique
 * WooCommerce, et les formulaires des landing pages. Une source sans
 * projet donne ses commandes au projet par defaut.
 */

async function admin() {
  const profile = await getSessionProfile();
  return profile && profile.role === "Admin"
    ? null
    : NextResponse.json({ error: "Reserve aux administrateurs." }, { status: 403 });
}

async function sources() {
  const [stores, forms, projets] = await Promise.all([
    getWooStores(),
    getWebFormsSettings(),
    listerProjetsCaches(),
  ]);
  const defaut = projetParDefaut(projets) ?? null;
  const projetDe = (id: string | undefined) => projetDeLaSource(id, projets) ?? defaut;
  return {
    sources: [
      ...stores.map((s) => ({
        type: "woo" as const,
        id: s.id,
        nom: s.name,
        detail: "Boutique WooCommerce",
        projetId: projetDe(s.projetId),
      })),
      {
        type: "forms" as const,
        id: "forms",
        nom: forms.origin ? forms.origin.replace(/^https?:\/\//, "") : "Formulaires",
        detail: "Formulaires des landing pages",
        projetId: projetDe(forms.projetId),
      },
    ],
  };
}

export async function GET() {
  const refus = await admin();
  if (refus) return refus;
  try {
    return NextResponse.json(await sources());
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const refus = await admin();
  if (refus) return refus;
  try {
    const body = await request.json().catch(() => ({}));
    const projetId = projetDeLaSource(body.projetId, await listerProjetsCaches());
    if (!projetId) return NextResponse.json({ error: "Projet inconnu." }, { status: 400 });

    if (body.type === "forms") {
      await setWebFormsProjet(projetId);
    } else if (body.type === "woo") {
      const stores = await getWooStores();
      if (!stores.some((s) => s.id === body.id)) {
        return NextResponse.json({ error: "Boutique inconnue." }, { status: 404 });
      }
      await saveIntegrationSettings("woocommerce", {
        stores: stores.map((s) => ({
          name: s.name,
          url: s.url,
          key: s.key,
          secret: s.secret,
          projetId: s.id === body.id ? projetId : s.projetId,
        })),
      });
    } else {
      return NextResponse.json({ error: "Source inconnue." }, { status: 400 });
    }
    return NextResponse.json(await sources());
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

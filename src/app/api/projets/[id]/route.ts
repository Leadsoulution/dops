import { NextResponse } from "next/server";
import { getSessionProfile } from "@/lib/supabase/auth";
import { modifierProjet, supprimerProjet } from "@/lib/supabase/projets";
import { estCouleur, estWhatsappApp, type WhatsappApp } from "@/lib/projets";

async function admin() {
  const profile = await getSessionProfile();
  return profile && profile.role === "Admin"
    ? null
    : NextResponse.json({ error: "Reserve aux administrateurs." }, { status: 403 });
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/projets/[id]">) {
  const refus = await admin();
  if (refus) return refus;
  const { id } = await ctx.params;
  try {
    const body = await request.json().catch(() => ({}));
    const changes: {
      nom?: string;
      couleur?: string;
      actif?: boolean;
      logo?: string | null;
      whatsapp_app?: WhatsappApp;
      whatsapp_numero?: string | null;
    } = {};
    if (body.nom !== undefined) {
      const nom = typeof body.nom === "string" ? body.nom.trim() : "";
      if (!nom || nom.length > 60) {
        return NextResponse.json({ error: "Donnez un nom au projet (60 caracteres au plus)." }, { status: 400 });
      }
      changes.nom = nom;
    }
    if (body.couleur !== undefined) {
      if (!estCouleur(body.couleur)) return NextResponse.json({ error: "Couleur invalide." }, { status: 400 });
      changes.couleur = body.couleur;
    }
    if (body.actif !== undefined) changes.actif = body.actif === true;
    if (body.logo !== undefined) {
      // Une image deposee par la page Projets (une adresse web), ou rien.
      if (body.logo !== null && !(typeof body.logo === "string" && /^https?:\/\/\S{1,500}$/.test(body.logo))) {
        return NextResponse.json({ error: "Logo invalide." }, { status: 400 });
      }
      changes.logo = body.logo;
    }
    if (body.whatsappApp !== undefined) {
      if (!estWhatsappApp(body.whatsappApp)) return NextResponse.json({ error: "WhatsApp invalide." }, { status: 400 });
      changes.whatsapp_app = body.whatsappApp;
    }
    if (body.whatsappNumero !== undefined) {
      const numero = typeof body.whatsappNumero === "string" ? body.whatsappNumero.trim() : "";
      if (numero && !/^\+?[0-9 ().-]{6,25}$/.test(numero)) {
        return NextResponse.json({ error: "Numero WhatsApp invalide." }, { status: 400 });
      }
      changes.whatsapp_numero = numero || null;
    }
    return NextResponse.json({ projet: await modifierProjet(id, changes) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 400 }
    );
  }
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/projets/[id]">) {
  const refus = await admin();
  if (refus) return refus;
  const { id } = await ctx.params;
  try {
    await supprimerProjet(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 400 }
    );
  }
}

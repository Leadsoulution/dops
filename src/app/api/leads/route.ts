import { NextRequest, NextResponse } from "next/server";
import { createLead, listLeads, updateLead, updateLeads } from "@/lib/supabase/leads";
import { isSupabaseServerConfigured } from "@/lib/supabase/server";
import { dansLaPortee, porteeCourante } from "@/lib/supabase/portee";
import { porteeActive, projetChoisi } from "@/lib/supabase/projet-actif";
import { listerProjetsCaches } from "@/lib/supabase/projets";
import { projetDeLaSource, voitLesProjets } from "@/lib/projets";
import { getSessionProfile } from "@/lib/supabase/auth";
import { recordLeadChanges } from "@/lib/supabase/lead-events";
import { horodaterSuivi } from "@/lib/suivi-livraison";
import { shouldDispatch } from "@/lib/forcelog/dispatch";
import { dispatchLead } from "@/lib/carriers/dispatch";

function notConfigured() {
  return NextResponse.json(
    { error: "Supabase non configure." },
    { status: 500 }
  );
}

export async function GET() {
  if (!isSupabaseServerConfigured) return notConfigured();
  try {
    // Chaque agente ne recoit que ses commandes ; un administrateur
    // recoit tout. Le tri se fait dans la requete, pas a l'affichage.
    const [leads, profile] = await Promise.all([
      listLeads(await porteeActive()),
      getSessionProfile().catch(() => null),
    ]);
    // Les agentes ne voient pas le projet d'une commande ; le robot
    // WhatsApp et les administrateurs, si. L'identifiant reste : il dit
    // depuis quel WhatsApp ecrire au client.
    if (!voitLesProjets(profile)) {
      for (const lead of leads) {
        delete lead.projet;
        delete lead.projetCouleur;
      }
    }
    return NextResponse.json({ leads });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isSupabaseServerConfigured) return notConfigured();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  if (!body?.reference || !body?.client || !body?.phone) {
    return NextResponse.json(
      { error: "Champs requis manquants (reference, client, phone)." },
      { status: 400 }
    );
  }

  try {
    /*
     * Le projet de la commande saisie a la main.
     *
     * Une agente ne cree que dans ses projets : celui qu'elle choisit
     * s'il en fait partie, sinon le premier des siens. Sans projet,
     * elle ne verrait pas la commande qu'elle vient de creer.
     */
    const portee = await porteeCourante();
    const projets = await listerProjetsCaches();
    // Sans choix dans le formulaire : le projet ouvert dans l'application.
    let projetId =
      projetDeLaSource(body.projetId, projets) ?? projetDeLaSource(await projetChoisi(), projets);
    if (portee !== null) {
      if (portee.projets.length === 0) {
        return NextResponse.json(
          { error: "Aucun projet ne vous est affecte : demandez-le a un administrateur." },
          { status: 403 }
        );
      }
      if (!projetId || !portee.projets.includes(projetId)) projetId = portee.projets[0];
    }
    return NextResponse.json(
      { lead: await createLead({ ...body, projetId }) },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

/** Bulk update, used by the multi-select "Assigner" / "Changer statut" actions. */
export async function PATCH(request: NextRequest) {
  if (!isSupabaseServerConfigured) return notConfigured();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide." }, { status: 400 });
  }

  const { ids, changes } = body ?? {};
  if (!Array.isArray(ids) || ids.length === 0 || !changes) {
    return NextResponse.json(
      { error: "Parametres requis : ids (tableau non vide) et changes." },
      { status: 400 }
    );
  }

  const profile = await getSessionProfile();
  const actor = { name: profile?.name ?? "Systeme", id: profile?.id };

  try {
    // L'etat d'avant, pour ne journaliser que ce qui change reellement.
    const before = new Map((await listLeads()).map((l) => [l.id, l]));

    /*
     * La cloison vaut aussi pour les actions groupees : une agente ne
     * touche qu'aux commandes qu'elle voit, et ne change pas une
     * commande de projet — c'est l'affaire d'un administrateur.
     */
    const portee = await porteeCourante();
    if (portee !== null) {
      const hors = ids.filter((id: string) => {
        const lead = before.get(id);
        return lead && !dansLaPortee(lead, portee);
      });
      if (hors.length > 0) {
        return NextResponse.json(
          { error: "Certaines commandes ne sont pas les votres." },
          { status: 403 }
        );
      }
      delete changes.projetId;
    } else if (changes.projetId !== undefined) {
      const projetId = projetDeLaSource(changes.projetId, await listerProjetsCaches());
      if (!projetId) return NextResponse.json({ error: "Projet inconnu." }, { status: 400 });
      changes.projetId = projetId;
    }
    // L'auteur du suivi est pris sur la session, jamais dans le
    // corps de la requete : c'est sur ce nom que l'equipe s'appuie
    // pour savoir qui a deja appele le client.
    const updated = await updateLeads(ids, horodaterSuivi(changes, actor.name));
    await Promise.all(
      updated.map(async (lead) => {
        const avant = before.get(lead.id);
        if (avant) await recordLeadChanges(avant, lead, actor);
      })
    );

    // Passage en "Confirme" : la commande part automatiquement chez
    // ForceLog, sauf si elle y a deja ete envoyee. Un echec transporteur
    // est enregistre dans `trackingError` et n'annule pas le changement
    // de statut.
    // Toute commande confirmee sans colis part maintenant, que le statut
    // vienne d'etre pose ou qu'il soit deja en place : corriger une ville
    // refusee doit suffire a relancer l'envoi.
    const aEnvoyer = updated.filter(shouldDispatch);
    if (aEnvoyer.length > 0) {
      const dispatched = await Promise.all(
        aEnvoyer.map(async (lead) =>
          updateLead(lead.id, await dispatchLead(lead))
        )
      );
      await Promise.all(
        dispatched.map(async (lead) => {
          const avant = updated.find((l) => l.id === lead.id);
          if (avant) {
            // L'expedition est le fait du transporteur, pas de la
            // personne qui a confirme.
            await recordLeadChanges(avant, lead, { name: "ForceLog" });
          }
        })
      );
      const byId = new Map(dispatched.map((lead) => [lead.id, lead]));
      return NextResponse.json({
        leads: updated.map((lead) => byId.get(lead.id) ?? lead),
      });
    }

    return NextResponse.json({ leads: updated });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erreur inattendue." },
      { status: 500 }
    );
  }
}

"use client";

import { useState } from "react";
import {
  CalendarClock,
  Check,
  Headset,
  Loader2,
  StickyNote,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { Lead } from "./leads-data";
import {
  SUIVI,
  basculer,
  reponseSuivi,
  type ReponseSuivi,
} from "@/lib/suivi-livraison";

/** "3 dec. 2026, 11:38", a l'heure du Maroc. */
function quand(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Casablanca",
  }).format(d);
}

const ICONES = {
  interesse: ThumbsUp,
  pas_interesse: ThumbsDown,
  plus_1_jour: CalendarClock,
  plus_2_jours: CalendarClock,
  plus_3_jours: CalendarClock,
} as const;

/** Deux boutons en haut (la reponse), trois en dessous (le delai). */
const RANGEES: ReponseSuivi[][] = [
  ["interesse", "pas_interesse"],
  ["plus_1_jour", "plus_2_jours", "plus_3_jours"],
];

/**
 * Suivi de livraison : ce que le client repond quand on le rappelle
 * apres un echec de livraison.
 *
 * La reponse est portee par la commande, pas par l'agent : des qu'un
 * agent l'a posee, tout le monde la voit, et la ligne se colore dans
 * la liste. C'est tout le but — un seul appel par client, au lieu que
 * chaque agent refasse le meme.
 */
export default function DeliveryFollowUpPanel({
  lead,
  onFollowUpChange,
  onFollowUpNoteChange,
}: {
  lead: Lead;
  /** `null` efface la reponse. Absente, les boutons ne sont pas cliquables. */
  onFollowUpChange?: (reponse: ReponseSuivi | null) => Promise<void> | void;
  onFollowUpNoteChange?: (note: string) => Promise<void> | void;
}) {
  const [pending, setPending] = useState<ReponseSuivi | "effacer" | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const pose = reponseSuivi(lead);

  /*
   * La note en cours de frappe et celle qui est enregistree voyagent
   * ensemble, comme dans le panneau d'appel : la saisie se remet au bon
   * texte quand la fiche change de commande ou quand la base renvoie la
   * valeur ecrite, sans effet qui ecraserait la frappe d'un rendu sur
   * l'autre.
   */
  const enregistree = lead.followupNote ?? "";
  const [note, setNote] = useState({
    leadId: lead.id,
    saved: enregistree,
    draft: enregistree,
  });
  if (note.leadId !== lead.id || note.saved !== enregistree) {
    setNote({ leadId: lead.id, saved: enregistree, draft: enregistree });
  }
  const modifiee = note.draft.trim() !== enregistree.trim();

  async function poser(reponse: ReponseSuivi | null) {
    if (!onFollowUpChange) return;
    setPending(reponse ?? "effacer");
    try {
      await onFollowUpChange(reponse);
    } finally {
      setPending(null);
    }
  }

  async function enregistrerNote() {
    if (!onFollowUpNoteChange) return;
    setSavingNote(true);
    try {
      await onFollowUpNoteChange(note.draft.trim());
    } finally {
      setSavingNote(false);
    }
  }

  return (
    <div>
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-blue-700">
        <Headset className="h-3 w-3" />
        SUIVI DE LIVRAISON
      </p>
      <div className="rounded-lg border-2 border-blue-400 px-3 py-2.5 text-[12.5px]">
        <p className="text-gray-400">
          Le client a-t-il toujours envie de sa commande ?
        </p>

        {RANGEES.map((rangee, i) => (
        <div
          key={i}
          className={`mt-2 grid gap-2 ${
            rangee.length === 2 ? "grid-cols-2" : "grid-cols-3"
          }`}
        >
          {rangee.map((reponse) => {
            const actif = pose === reponse;
            const Icone = ICONES[reponse];
            // Le bouton deja choisi retire la reponse : c'est le meme
            // geste qui la pose et qui la defait, sans aller chercher
            // une commande d'effacement ailleurs dans le panneau.
            const enCours =
              pending === reponse || (actif && pending === "effacer");
            return (
              <button
                key={reponse}
                onClick={() => poser(basculer(pose, reponse))}
                disabled={!onFollowUpChange || pending !== null}
                title={
                  actif
                    ? "Appuyer de nouveau pour retirer cette reponse"
                    : undefined
                }
                className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-1 py-2.5 text-[12.5px] font-medium transition-colors disabled:opacity-60 ${
                  SUIVI[reponse].bouton
                } ${actif ? "ring-2 ring-gray-900 ring-offset-1" : ""}`}
              >
                {enCours ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : actif ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Icone className="h-3.5 w-3.5" />
                )}
                {SUIVI[reponse].libelle}
              </button>
            );
          })}
        </div>
        ))}
        {pose && onFollowUpChange && (
          <p className="mt-1.5 text-[11.5px] text-gray-400">
            Appuyez de nouveau sur le meme bouton pour retirer cette reponse.
          </p>
        )}

        {/*
          Qui a appele, et quand. C'est la moitie de l'interet du
          panneau : un agent qui voit un nom ici sait qu'il n'a pas a
          refaire l'appel.
        */}
        <div className="mt-2.5 border-t border-blue-200 pt-2.5">
          <p className="text-gray-400">Assigne au suivi</p>
          {pose ? (
            <p className="text-gray-700">
              <span className="font-medium">
                {lead.followupBy?.trim() || "Inconnu"}
              </span>
              <span className="text-gray-500">
                {" "}
                &mdash; {SUIVI[pose].libelle.toLowerCase()}
              </span>
              {lead.followupAt && quand(lead.followupAt) && (
                <span className="block text-[11.5px] text-gray-400">
                  {quand(lead.followupAt)}
                </span>
              )}
            </p>
          ) : (
            <p className="text-[12px] text-gray-400">
              Personne n&apos;a encore rappele ce client.
            </p>
          )}
        </div>

        {/*
          La note du suivi, distincte de la consigne de livraison : ici
          on ecrit ce que le client a dit au telephone ("il part en
          voyage", "il veut une autre taille"), pas une instruction
          pour le livreur.
        */}
        <div className="mt-2.5 border-t border-blue-200 pt-2.5">
          <p className="mb-1.5 flex items-center gap-1.5 text-gray-400">
            <StickyNote className="h-3 w-3" />
            Note du client
          </p>
          <textarea
            value={note.draft}
            onChange={(e) => setNote({ ...note, draft: e.target.value })}
            disabled={!onFollowUpNoteChange}
            rows={2}
            maxLength={255}
            placeholder="Ce que le client a repondu pendant l'appel de suivi..."
            className="w-full resize-y rounded-lg border border-gray-300 px-2.5 py-2 text-[12.5px] text-gray-700 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none disabled:bg-gray-50"
          />
          {modifiee && onFollowUpNoteChange && (
            <div className="mt-1.5 flex gap-2">
              <button
                onClick={enregistrerNote}
                disabled={savingNote}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-gray-900 py-2 text-[12.5px] font-medium text-white hover:bg-gray-800 disabled:opacity-60"
              >
                {savingNote && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Enregistrer la note
              </button>
              <button
                onClick={() => setNote({ ...note, draft: note.saved })}
                disabled={savingNote}
                className="rounded-lg border border-gray-300 px-3 py-2 text-[12.5px] font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-60"
              >
                Annuler
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

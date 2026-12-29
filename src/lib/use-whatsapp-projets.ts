"use client";

import { useEffect, useState } from "react";
import type { Projet } from "@/lib/projets";

/**
 * Les projets de l'agente, lus une fois par page : chacun dit depuis
 * quel WhatsApp ecrire a ses clients.
 */
let enCours: Promise<Projet[]> | null = null;

function charger(): Promise<Projet[]> {
  enCours ??= fetch("/api/projets/choix")
    .then((r) => (r.ok ? r.json() : { projets: [] }))
    .then((d: { projets?: Projet[] }) => d.projets ?? [])
    .catch(() => {
      // Un echec ne doit pas rester en memoire : on reessaiera.
      enCours = null;
      return [];
    });
  return enCours;
}

export function useWhatsappProjets(): Projet[] {
  const [projets, setProjets] = useState<Projet[]>([]);
  useEffect(() => {
    let actif = true;
    charger().then((p) => {
      if (actif) setProjets(p);
    });
    return () => {
      actif = false;
    };
  }, []);
  return projets;
}

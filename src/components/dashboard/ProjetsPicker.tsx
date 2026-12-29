"use client";

import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import type { Projet } from "@/lib/projets";

/**
 * Les projets d'un compte, a cocher comme les pages accessibles.
 *
 * Une agente ne voit que les commandes des projets coches ; sans
 * aucun, sa liste reste vide. Un administrateur les voit tous : il n'y
 * a rien a cocher pour lui.
 */
export default function ProjetsPicker({
  role,
  value,
  onChange,
  toutCocherAuDepart = false,
}: {
  role: string;
  value: string[];
  onChange: (next: string[]) => void;
  /** Pour un compte neuf : tous les projets coches, a decocher au besoin. */
  toutCocherAuDepart?: boolean;
}) {
  const [projets, setProjets] = useState<Projet[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    fetch("/api/projets")
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (annule) return;
        if (!res.ok) setErreur(data.error ?? "Projets illisibles.");
        else {
          const liste: Projet[] = data.projets ?? [];
          setProjets(liste);
          if (toutCocherAuDepart) onChange(liste.filter((p) => p.actif).map((p) => p.id));
        }
      })
      .catch(() => !annule && setErreur("Projets illisibles."));
    return () => {
      annule = true;
    };
    // Lu une fois a l'ouverture : la liste des projets ne change pas
    // pendant qu'on remplit la fiche.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (role === "Admin") {
    return (
      <div className="rounded-lg border border-gray-200 px-3 py-2.5">
        <p className="text-[12.5px] font-medium text-gray-700">Projets</p>
        <p className="text-[11.5px] text-gray-500">Un administrateur voit les commandes de tous les projets.</p>
      </div>
    );
  }

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  const connus = (projets ?? []).filter((p) => value.includes(p.id)).length;

  return (
    <div className="rounded-lg border border-gray-200">
      <div className="flex items-center justify-between border-b border-gray-100 px-3 py-2">
        <p className="text-[12.5px] font-medium text-gray-700">
          Projets{" "}
          {projets && (
            <span className="font-mono text-gray-400">
              ({connus}/{projets.length})
            </span>
          )}
        </p>
        {projets && projets.length > 1 && (
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => onChange(projets.map((p) => p.id))}
              className="rounded-md px-2 py-1 text-[11.5px] font-medium text-blue-600 hover:bg-blue-50"
            >
              Tout
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="rounded-md px-2 py-1 text-[11.5px] font-medium text-gray-500 hover:bg-gray-100"
            >
              Aucun
            </button>
          </div>
        )}
      </div>
      <div className="max-h-44 overflow-y-auto p-2">
        {erreur && <p className="px-1.5 py-1 text-[12px] text-red-600">{erreur}</p>}
        {!projets && !erreur && (
          <p className="flex items-center gap-1.5 px-1.5 py-1 text-[12px] text-gray-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Chargement...
          </p>
        )}
        {projets?.map((p) => {
          const checked = value.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => toggle(p.id)}
              className="flex w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left hover:bg-gray-50"
            >
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                  checked ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 bg-white"
                }`}
              >
                {checked && <Check className="h-3 w-3" />}
              </span>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.couleur }} />
              <span className="text-[12.5px] text-gray-700">{p.nom}</span>
              {!p.actif && <span className="text-[11px] text-gray-400">(desactive)</span>}
            </button>
          );
        })}
        {projets && value.length === 0 && (
          <p className="px-1.5 pt-1 text-[11.5px] text-amber-700">
            Aucun projet coche : cette agente ne verra aucune commande.
          </p>
        )}
      </div>
    </div>
  );
}

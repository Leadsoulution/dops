"use client";

import { useRef, useState } from "react";
import { Calendar, Check, Flag, UserPlus, X } from "lucide-react";
import AnchoredMenu from "./AnchoredMenu";
import {
  PRIORITES,
  STATUTS,
  type Personne,
  type PrioriteTache,
  type StatutTache,
} from "@/lib/taches";
import { moroccoDate, moroccoDateShift } from "@/lib/morocco-day";

/**
 * Les petites pieces des Taches, partagees par la liste, le tableau et
 * la fiche : avatar, statut, priorite, echeance. Chacune s'ouvre sur un
 * menu ancre, comme dans ClickUp, ou tout se change d'un clic sans
 * ouvrir la tache.
 */

export function initiales(nom: string): string {
  return (
    nom
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((m) => m[0]?.toUpperCase())
      .join("") || "?"
  );
}

export function Avatar({
  personne,
  taille = 24,
}: {
  personne: Personne | undefined;
  taille?: number;
}) {
  return (
    <span
      title={personne?.name ?? "Compte supprime"}
      style={{ width: taille, height: taille, fontSize: taille * 0.42 }}
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white ${
        personne?.avatarColor ?? "bg-gray-400"
      }`}
    >
      {initiales(personne?.name ?? "?")}
    </span>
  );
}

export function PileAvatars({
  ids,
  personnes,
  taille = 24,
}: {
  ids: string[];
  personnes: Map<string, Personne>;
  taille?: number;
}) {
  if (ids.length === 0) {
    return (
      <span
        style={{ width: taille, height: taille }}
        className="flex items-center justify-center rounded-full border border-dashed border-gray-300 text-gray-400"
      >
        <UserPlus className="h-3 w-3" />
      </span>
    );
  }
  const visibles = ids.slice(0, 3);
  return (
    <span className="flex -space-x-1.5">
      {visibles.map((id) => (
        <Avatar key={id} personne={personnes.get(id)} taille={taille} />
      ))}
      {ids.length > 3 && (
        <span
          style={{ width: taille, height: taille }}
          className="flex items-center justify-center rounded-full bg-gray-200 text-[10px] font-semibold text-gray-600 ring-2 ring-white"
        >
          +{ids.length - 3}
        </span>
      )}
    </span>
  );
}

export const statutDe = (key: StatutTache) => STATUTS.find((s) => s.key === key) ?? STATUTS[0];
export const prioriteDe = (key: PrioriteTache | null) =>
  key ? PRIORITES.find((p) => p.key === key) ?? null : null;

/** Le rond de statut de ClickUp : vide, a moitie, coche. */
export function RondStatut({ statut, taille = 14 }: { statut: StatutTache; taille?: number }) {
  const s = statutDe(statut);
  if (statut === "termine") {
    return (
      <span
        style={{ width: taille, height: taille, backgroundColor: s.couleur }}
        className="flex items-center justify-center rounded-full text-white"
      >
        <Check style={{ width: taille - 4, height: taille - 4 }} strokeWidth={3} />
      </span>
    );
  }
  return (
    <span
      style={{
        width: taille,
        height: taille,
        borderColor: s.couleur,
        background:
          statut === "en_cours"
            ? `linear-gradient(90deg, ${s.couleur} 50%, transparent 50%)`
            : undefined,
      }}
      className="block rounded-full border-2"
    />
  );
}

/** Une pastille de statut pleine, comme les en-tetes de groupe de ClickUp. */
export function PastilleStatut({ statut }: { statut: StatutTache }) {
  const s = statutDe(statut);
  return (
    <span
      style={{ backgroundColor: s.couleur }}
      className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-semibold tracking-wide text-white"
    >
      {s.libelle}
    </span>
  );
}

/** Un bouton qui ouvre un menu ancre sous lui. */
function Deroulant({
  bouton,
  largeur = 180,
  desactive,
  titre,
  children,
  className = "",
}: {
  bouton: React.ReactNode;
  largeur?: number;
  desactive?: boolean;
  titre?: string;
  children: (fermer: () => void) => React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button
        ref={ref}
        type="button"
        title={titre}
        disabled={desactive}
        onClick={(e) => {
          e.stopPropagation();
          setOuvert((v) => !v);
        }}
        className={`rounded disabled:cursor-default ${className}`}
      >
        {bouton}
      </button>
      <AnchoredMenu open={ouvert} anchorRef={ref} onClose={() => setOuvert(false)} width={largeur}>
        <div onClick={(e) => e.stopPropagation()}>{children(() => setOuvert(false))}</div>
      </AnchoredMenu>
    </>
  );
}

function LigneMenu({
  actif,
  onClick,
  children,
}: {
  actif?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] text-gray-700 hover:bg-gray-50"
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {actif && <Check className="h-3.5 w-3.5 text-blue-600" />}
    </button>
  );
}

export function MenuStatut({
  statut,
  onChange,
  bouton,
}: {
  statut: StatutTache;
  onChange: (s: StatutTache) => void;
  bouton?: React.ReactNode;
}) {
  return (
    <Deroulant
      titre="Changer le statut"
      className="flex items-center"
      bouton={bouton ?? <RondStatut statut={statut} />}
    >
      {(fermer) => (
        <>
          <p className="px-3 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">
            Statut
          </p>
          {STATUTS.map((s) => (
            <LigneMenu
              key={s.key}
              actif={s.key === statut}
              onClick={() => {
                fermer();
                if (s.key !== statut) onChange(s.key);
              }}
            >
              <RondStatut statut={s.key} />
              {s.libelle}
            </LigneMenu>
          ))}
        </>
      )}
    </Deroulant>
  );
}

export function DrapeauPriorite({ priorite }: { priorite: PrioriteTache | null }) {
  const p = prioriteDe(priorite);
  if (!p) return <Flag className="h-3.5 w-3.5 text-gray-300" />;
  return <Flag className="h-3.5 w-3.5" style={{ color: p.couleur }} fill={p.couleur} />;
}

export function MenuPriorite({
  priorite,
  onChange,
  avecLibelle = false,
}: {
  priorite: PrioriteTache | null;
  onChange: (p: PrioriteTache | null) => void;
  avecLibelle?: boolean;
}) {
  const p = prioriteDe(priorite);
  return (
    <Deroulant
      titre="Priorite"
      className="flex items-center gap-1.5 px-1 py-0.5 hover:bg-gray-100"
      bouton={
        <>
          <DrapeauPriorite priorite={priorite} />
          {avecLibelle && (
            <span className={`text-[12.5px] ${p ? "text-gray-700" : "text-gray-400"}`}>
              {p?.libelle ?? "Aucune"}
            </span>
          )}
        </>
      }
    >
      {(fermer) => (
        <>
          <p className="px-3 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">
            Priorite
          </p>
          {PRIORITES.map((x) => (
            <LigneMenu
              key={x.key}
              actif={x.key === priorite}
              onClick={() => {
                fermer();
                onChange(x.key);
              }}
            >
              <DrapeauPriorite priorite={x.key} />
              {x.libelle}
            </LigneMenu>
          ))}
          {priorite && (
            <LigneMenu
              onClick={() => {
                fermer();
                onChange(null);
              }}
            >
              <X className="h-3.5 w-3.5 text-gray-400" />
              Retirer
            </LigneMenu>
          )}
        </>
      )}
    </Deroulant>
  );
}

/**
 * Qui fait la tache. Seul un administrateur choisit ; un agent voit
 * les avatars sans pouvoir les changer.
 */
export function MenuAssignes({
  ids,
  personnes,
  modifiable,
  onChange,
  avecNoms = false,
}: {
  ids: string[];
  personnes: Map<string, Personne>;
  modifiable: boolean;
  onChange: (ids: string[]) => void;
  avecNoms?: boolean;
}) {
  const choix = [...personnes.values()].filter((p) => p.actif || ids.includes(p.id));
  const pile = <PileAvatars ids={ids} personnes={personnes} />;
  const contenu = avecNoms ? (
    <span className="flex items-center gap-2">
      {pile}
      <span className="truncate text-[12.5px] text-gray-700">
        {ids.length === 0
          ? "Personne"
          : ids.map((id) => personnes.get(id)?.name ?? "?").join(", ")}
      </span>
    </span>
  ) : (
    pile
  );

  if (!modifiable) {
    return <span className="flex items-center">{contenu}</span>;
  }
  return (
    <Deroulant
      titre="Assigner"
      largeur={220}
      className="flex items-center px-1 py-0.5 hover:bg-gray-100"
      bouton={contenu}
    >
      {() => (
        <div className="max-h-64 overflow-y-auto">
          <p className="px-3 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">
            Assigner a
          </p>
          {choix.map((p) => {
            const actif = ids.includes(p.id);
            return (
              <LigneMenu
                key={p.id}
                actif={actif}
                onClick={() =>
                  onChange(actif ? ids.filter((x) => x !== p.id) : [...ids, p.id])
                }
              >
                <Avatar personne={p} taille={20} />
                <span className="truncate">{p.name}</span>
              </LigneMenu>
            );
          })}
        </div>
      )}
    </Deroulant>
  );
}

const MOIS = ["janv.", "fevr.", "mars", "avr.", "mai", "juin", "juil.", "aout", "sept.", "oct.", "nov.", "dec."];

/** "Aujourd'hui", "Demain", "Hier", ou "12 dec." comme ClickUp. */
export function libelleEcheance(jour: string, aujourdhui = moroccoDate()): string {
  if (jour === aujourdhui) return "Aujourd'hui";
  if (jour === moroccoDateShift(aujourdhui, 1)) return "Demain";
  if (jour === moroccoDateShift(aujourdhui, -1)) return "Hier";
  const [a, m, j] = jour.split("-").map(Number);
  const annee = a !== Number(aujourdhui.slice(0, 4)) ? ` ${a}` : "";
  return `${j} ${MOIS[m - 1]}${annee}`;
}

export function MenuEcheance({
  jour,
  enRetard,
  onChange,
  avecIcone = true,
}: {
  jour: string | null;
  enRetard: boolean;
  onChange: (j: string | null) => void;
  avecIcone?: boolean;
}) {
  const aujourdhui = moroccoDate();
  const raccourcis: [string, string][] = [
    ["Aujourd'hui", aujourdhui],
    ["Demain", moroccoDateShift(aujourdhui, 1)],
    ["Dans 3 jours", moroccoDateShift(aujourdhui, 3)],
    ["Semaine prochaine", moroccoDateShift(aujourdhui, 7)],
  ];
  return (
    <Deroulant
      titre="Echeance"
      largeur={220}
      className="flex items-center gap-1.5 px-1 py-0.5 hover:bg-gray-100"
      bouton={
        jour ? (
          <span className={`text-[12.5px] ${enRetard ? "font-medium text-red-600" : "text-gray-600"}`}>
            {libelleEcheance(jour, aujourdhui)}
          </span>
        ) : avecIcone ? (
          <Calendar className="h-3.5 w-3.5 text-gray-300" />
        ) : (
          <span className="text-[12.5px] text-gray-400">Aucune</span>
        )
      }
    >
      {(fermer) => (
        <>
          <p className="px-3 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-gray-400">
            Echeance
          </p>
          {raccourcis.map(([libelle, valeur]) => (
            <LigneMenu
              key={libelle}
              actif={jour === valeur}
              onClick={() => {
                fermer();
                onChange(valeur);
              }}
            >
              {libelle}
              <span className="ml-auto text-[11px] text-gray-400">{libelleEcheance(valeur, aujourdhui)}</span>
            </LigneMenu>
          ))}
          <div className="border-t border-gray-100 px-3 py-2">
            <input
              type="date"
              value={jour ?? ""}
              onChange={(e) => {
                fermer();
                onChange(e.target.value || null);
              }}
              className="w-full rounded-md border border-gray-300 px-2 py-1 text-[12.5px] text-gray-700 focus:border-blue-500 focus:outline-none"
            />
          </div>
          {jour && (
            <LigneMenu
              onClick={() => {
                fermer();
                onChange(null);
              }}
            >
              <X className="h-3.5 w-3.5 text-gray-400" />
              Retirer l&apos;echeance
            </LigneMenu>
          )}
        </>
      )}
    </Deroulant>
  );
}

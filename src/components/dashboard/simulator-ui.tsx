"use client";

import { useState } from "react";
import { lireNombre } from "@/lib/simulateur";

/** Deux decimales au plus, sans zeros inutiles, pour un champ de saisie. */
export const pourChamp = (n: number) =>
  String(Math.round(n * 100) / 100).replace(".", ",");

export function Carte({
  titre,
  action,
  children,
}: {
  titre: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold text-gray-900">{titre}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Indicateur({
  titre,
  valeur,
  couleur,
  note,
}: {
  titre: string;
  valeur: string;
  couleur: string;
  note: string;
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3.5">
      <p className="text-[12.5px] font-medium text-gray-500">{titre}</p>
      <p className={`mt-1 font-mono text-[19px] font-semibold ${couleur}`}>{valeur}</p>
      <p className="text-[11.5px] text-gray-400">{note}</p>
    </div>
  );
}

/**
 * Un champ chiffre qui laisse taper librement.
 *
 * Pendant la frappe il montre le texte exact ; sans cela "12," perdrait
 * sa virgule a chaque touche. En sortant, il revient au nombre retenu.
 */
export function ChampNombre({
  libelle,
  libelleCache = false,
  valeur,
  onChange,
  unite,
  sansVirgule = false,
}: {
  libelle: string;
  /** Lu par les lecteurs d'ecran, mais deja ecrit ailleurs a l'ecran. */
  libelleCache?: boolean;
  valeur: number;
  onChange: (n: number) => void;
  unite?: string;
  sansVirgule?: boolean;
}) {
  const [frappe, setFrappe] = useState<string | null>(null);
  return (
    <label className="block min-w-0">
      <span
        className={
          libelleCache ? "sr-only" : "mb-1 block truncate text-[12px] text-gray-500"
        }
        title={libelle}
      >
        {libelle}
      </span>
      <span className="flex items-center rounded-lg border border-gray-300 bg-white focus-within:border-blue-500">
        <input
          type="text"
          inputMode={sansVirgule ? "numeric" : "decimal"}
          value={frappe ?? pourChamp(valeur)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const texte = e.target.value.replace(sansVirgule ? /[^0-9]/g : /[^0-9.,]/g, "");
            setFrappe(texte);
            onChange(lireNombre(texte));
          }}
          onBlur={() => setFrappe(null)}
          className="w-full min-w-0 rounded-lg bg-transparent px-2.5 py-2 font-mono text-[13px] text-gray-800 focus:outline-none"
        />
        {unite && <span className="shrink-0 pr-2.5 text-[11.5px] text-gray-400">{unite}</span>}
      </span>
    </label>
  );
}

export function Curseur({
  libelle,
  valeur,
  onChange,
}: {
  libelle: string;
  valeur: number;
  onChange: (n: number) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-[12.5px] font-medium text-gray-700">{libelle}</p>
      <div className="grid grid-cols-[1fr_92px] items-center gap-3">
        <input
          type="range"
          aria-label={libelle}
          min={0}
          max={100}
          step={1}
          value={valeur}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full cursor-pointer accent-blue-600"
        />
        <ChampNombre
          libelle={`${libelle}, en pourcentage`}
          libelleCache
          unite="%"
          valeur={valeur}
          onChange={(n) => onChange(Math.min(100, n))}
        />
      </div>
    </div>
  );
}

/** La part de chaque cout, en anneau. */
export function Anneau({
  parts,
  total,
}: {
  parts: { couleur: string; valeur: number }[];
  total: string;
}) {
  const somme = parts.reduce((s, p) => s + p.valeur, 0);
  const rayon = 42;
  const tour = 2 * Math.PI * rayon;
  return (
    <div className="relative mx-auto h-[200px] w-[200px]">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={rayon} fill="none" stroke="#e5e7eb" strokeWidth="10" />
        {somme > 0 &&
          parts.map((p, i) => {
            const avant = parts.slice(0, i).reduce((s, x) => s + x.valeur, 0);
            return (
              <circle
                key={p.couleur}
                cx="50"
                cy="50"
                r={rayon}
                fill="none"
                stroke={p.couleur}
                strokeWidth="10"
                strokeDasharray={`${(p.valeur / somme) * tour} ${tour}`}
                strokeDashoffset={-(avant / somme) * tour}
              />
            );
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
        <span className="font-mono text-[14px] font-semibold text-gray-900">{total}</span>
        <span className="text-[11.5px] text-gray-500">Total des couts</span>
      </div>
    </div>
  );
}

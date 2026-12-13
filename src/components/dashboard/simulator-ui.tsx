"use client";

import { useState } from "react";
import { lireNombre, repartir } from "@/lib/simulateur";
import css from "./simulator.module.css";

/** Deux decimales au plus, sans zeros inutiles, pour un champ de saisie. */
export const pourChamp = (n: number) => String(Math.round(n * 100) / 100);

export function Carte({
  titre,
  action,
  className = "",
  children,
}: {
  titre: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`rounded-[11px] border border-(--bord) bg-(--carte) p-5 ${className}`}
    >
      <div className="flex h-5 items-center justify-between gap-2">
        <h2 className="shrink-0 text-sm font-bold text-(--titre)">{titre}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export type Montant = { signe: string; symbole: string; entier: string; decimales: string };

/** Une des trois grandes cartes de resultat. */
export function Resultat({
  titre,
  montant,
  note,
  Icone,
  plein = false,
}: {
  titre: string;
  montant: Montant;
  note: string;
  Icone: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  /** Fond colore et texte blanc, pour le benefice net. */
  plein?: boolean;
}) {
  const { signe, symbole, entier, decimales } = montant;
  const longueur = (signe + symbole + entier + decimales).length;
  return (
    <div
      className={`${css.resultat} relative min-h-[126px] overflow-hidden rounded-[11px] p-5 ${
        plein ? `${css.degrade} text-white` : "border border-(--bord) bg-(--carte)"
      }`}
    >
      <div className="@container relative z-[1]">
        <div className={css.resultatTexte}>
          <p className={`text-xs font-semibold ${plein ? "" : "text-(--texte)"}`}>{titre}</p>
          <p
            className={`mt-1 flex h-11 items-baseline whitespace-nowrap leading-[44px] font-extrabold tracking-tight ${
              plein ? "" : css.chiffre
            }`}
            // Un long montant retrecit au lieu d'etre coupe par la carte.
            style={{ fontSize: `min(36px, ${(100 / (longueur * 0.58)).toFixed(2)}cqw)` }}
          >
            {signe && <span>{signe}</span>}
            {symbole && (
              <span className="mr-[0.35rem] text-[0.8em] font-semibold opacity-70">{symbole}</span>
            )}
            <span>{entier}</span>
            {decimales && <span className="text-[0.7em] font-bold">{decimales}</span>}
          </p>
          <p className={`mt-1 text-xs font-medium ${plein ? "" : "text-slate-400"}`}>{note}</p>
        </div>
      </div>
      <Icone
        strokeWidth={1}
        className={`${css.resultatIcone} pointer-events-none absolute top-1/2 right-2.5 h-[86px] w-[86px] opacity-20 ${
          plein ? "" : "text-(--haut)"
        }`}
      />
    </div>
  );
}

/**
 * Un champ chiffre qui laisse taper librement.
 *
 * Pendant la frappe il montre le texte exact ; sans cela "12." perdrait
 * son point a chaque touche. En sortant, il revient au nombre retenu.
 */
export function ChampNombre({
  libelle,
  libelleCache = false,
  valeur,
  onChange,
  avant,
  apres,
  taille = "moyen",
  sansVirgule = false,
}: {
  libelle: string;
  /** Lu par les lecteurs d'ecran, mais deja ecrit ailleurs a l'ecran. */
  libelleCache?: boolean;
  valeur: number;
  onChange: (n: number) => void;
  /** La devise, devant le nombre. */
  avant?: string;
  /** Le signe %, derriere. */
  apres?: string;
  taille?: "petit" | "moyen" | "grand" | "taux";
  sansVirgule?: boolean;
}) {
  const [frappe, setFrappe] = useState<string | null>(null);
  const cadre = {
    petit: "h-[30px] px-2.5",
    moyen: "h-[34px] px-3",
    grand: "h-[42px] px-3",
    taux: "h-[30px] px-1.5",
  }[taille];
  return (
    <label className="block min-w-0">
      <span
        className={
          libelleCache
            ? "sr-only"
            : `mb-1 block truncate font-medium text-(--libelle) ${
                taille === "petit" ? "text-[11px] leading-[16.5px]" : "text-xs"
              }`
        }
        title={libelle}
      >
        {libelle}
      </span>
      <span
        className={`flex items-center rounded-[5.6px] border border-(--bord) bg-(--champ) focus-within:border-(--bleu) ${cadre}`}
      >
        {avant && (
          <span className="mr-2 shrink-0 text-xs font-semibold text-slate-500">{avant}</span>
        )}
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
          className={`w-full min-w-0 bg-transparent text-xs font-bold text-(--texte) outline-none ${
            taille === "taux" ? "text-right" : ""
          }`}
        />
        {apres && (
          <span
            className={`shrink-0 text-xs font-medium text-(--gris) ${
              taille === "taux" ? "ml-0.5" : "ml-1"
            }`}
          >
            {apres}
          </span>
        )}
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
      <p className="mb-1.5 text-xs font-medium text-(--libelle)">{libelle}</p>
      <div className="flex h-[30px] items-center gap-3">
        <input
          type="range"
          aria-label={libelle}
          min={0}
          max={100}
          step={0.1}
          value={valeur}
          onChange={(e) => onChange(Number(e.target.value))}
          className={`${css.curseur} w-full min-w-0`}
          style={{ "--part": `${valeur}%` } as React.CSSProperties}
        />
        <div className="w-14 shrink-0">
          <ChampNombre
            libelle={`${libelle}, percent`}
            libelleCache
            taille="taux"
            apres="%"
            valeur={valeur}
            onChange={(n) => onChange(Math.min(100, n))}
          />
        </div>
      </div>
    </div>
  );
}

const TRAITS = 100;

/** La part de chaque cout, en cent traits disposes en cercle. */
export function Anneau({
  parts,
  total,
  argent,
}: {
  parts: { nom: string; couleur: string; valeur: number }[];
  total: string;
  argent: (n: number) => string;
}) {
  const [survol, setSurvol] = useState<{ i: number; x: number; y: number } | null>(null);
  const traits = repartir(parts.map((p) => p.valeur), TRAITS);
  const somme = parts.reduce((s, p) => s + p.valeur, 0);
  const vise = survol ? parts[survol.i] : null;

  return (
    <div className="relative h-[268px] w-[268px]" onPointerLeave={() => setSurvol(null)}>
      <svg viewBox="-134 -134 268 268" className="h-full w-full" aria-hidden="true">
        {Array.from({ length: TRAITS }, (_, n) => {
          const i = traits[n] ?? -1;
          const actif = survol?.i === i;
          return (
            <g
              key={n}
              className={css.trait}
              style={{ animationDelay: `${n * 9}ms` }}
              transform={`rotate(${(n * 360) / TRAITS})`}
            >
              <line
                y1={actif ? -126.5 : -122}
                y2={actif ? -98 : -97.6}
                stroke={i < 0 ? "var(--bord)" : parts[i].couleur}
                strokeWidth={3.36}
                strokeLinecap="round"
                opacity={survol && !actif ? 0.35 : 1}
              />
              {i >= 0 && (
                // Plus large que le trait, pour que le survol ne saute pas
                // d'un interstice a l'autre.
                <line
                  y1={-130}
                  y2={-90}
                  stroke="transparent"
                  strokeWidth={8}
                  className="cursor-pointer"
                  onPointerMove={(e) => {
                    const boite = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
                    setSurvol({ i, x: e.clientX - boite.left, y: e.clientY - boite.top });
                  }}
                />
              )}
            </g>
          );
        })}
        <circle r={88} fill="transparent" onPointerEnter={() => setSurvol(null)} />
      </svg>
      <div
        className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center transition-opacity duration-200 ${
          survol ? "opacity-30" : ""
        }`}
      >
        <span className="text-[19.2px] leading-tight font-bold tracking-tight text-(--texte)">
          {total}
        </span>
        <span className="mt-0.5 text-[9.6px] leading-tight font-semibold text-slate-400">
          Total Costs
        </span>
      </div>
      {survol && vise && (
        <div
          className="pointer-events-none absolute z-10 rounded-[5.6px] border border-white/20 bg-slate-900/95 px-3 py-[7px] whitespace-nowrap text-white"
          style={{
            left: survol.x,
            top: survol.y,
            transform: "translate(-50%, calc(-100% - 12px))",
          }}
        >
          <p className="mb-0.5 flex items-center gap-1.5 text-xs font-bold tracking-wide">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: vise.couleur }}
            />
            {vise.nom}
          </p>
          <p className="flex items-baseline gap-1.5 text-sm font-extrabold tracking-tight">
            {argent(vise.valeur)}
            <span className="text-[11px] font-semibold text-white/70">
              ({((vise.valeur / somme) * 100).toFixed(1)}%)
            </span>
          </p>
        </div>
      )}
    </div>
  );
}

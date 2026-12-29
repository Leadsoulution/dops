/* eslint-disable @next/next/no-img-element -- logo depose par l'administrateur, de taille connue */
import { initialeProjet } from "@/lib/projets";

/**
 * Le logo d'un projet ; a defaut, son initiale sur sa couleur. Une
 * seule definition pour l'ecran d'entree, le menu et la page Projets.
 */
export default function ProjetLogo({
  nom,
  couleur,
  logo,
  taille = 40,
  className = "",
}: {
  nom: string;
  couleur: string;
  logo?: string | null;
  taille?: number;
  className?: string;
}) {
  const style = { width: taille, height: taille };
  if (logo) {
    return (
      <img
        src={logo}
        alt={nom}
        style={style}
        className={`shrink-0 rounded-xl border border-gray-100 bg-white object-contain ${className}`}
      />
    );
  }
  return (
    <span
      style={{ ...style, background: couleur, fontSize: Math.round(taille * 0.42) }}
      className={`flex shrink-0 items-center justify-center rounded-xl font-bold text-white ${className}`}
    >
      {initialeProjet(nom)}
    </span>
  );
}

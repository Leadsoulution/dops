"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Layers, Loader2, LogOut, RefreshCw } from "lucide-react";
import ProjetLogo from "./ProjetLogo";
import { useSignOut } from "@/components/auth/useSignOut";
import { currentProfile } from "@/lib/session";
import { TOUS_LES_PROJETS, voitLesProjets, type Projet } from "@/lib/projets";

/**
 * L'ecran d'entree : les projets de la personne, avec leur logo et
 * leur nom. Le choix filtre ensuite toute l'application ; il se change
 * depuis le menu en haut a droite.
 */
export default function ChoixProjet() {
  const suite = useSearchParams().get("suite");
  const { signOut, signingOut } = useSignOut();
  const [projets, setProjets] = useState<Projet[] | null>(null);
  const [nom, setNom] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState<string | null>(null);
  const [essai, setEssai] = useState(0);

  /*
   * Une agente ne choisit pas de projet : elle voit toutes ses commandes
   * dans un meme espace. Elle traverse donc cet ecran sans s'y arreter,
   * sauf si aucun projet ne lui est affecte — le message le lui dit.
   */
  const [agente, setAgente] = useState<boolean | null>(null);

  useEffect(() => {
    let annule = false;
    currentProfile().then((p) => {
      if (annule) return;
      if (p) setNom(p.name.split(/\s+/)[0]);
      setAgente(!voitLesProjets(p));
    });
    fetch("/api/projets/choix")
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (annule) return;
        if (!res.ok) setErreur(data.error ?? "Projets illisibles.");
        else setProjets(data.projets ?? []);
      })
      .catch(() => !annule && setErreur("Le serveur ne repond pas."));
    return () => {
      annule = true;
    };
  }, [essai]);

  const passeDirectement = agente === true && projets !== null && projets.length > 0;
  useEffect(() => {
    // L'entree d'une agente : tous ses projets, sans rien demander.
    if (passeDirectement && envoi === null && !erreur) void choisir(TOUS_LES_PROJETS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passeDirectement]);

  async function choisir(projetId: string) {
    setEnvoi(projetId);
    setErreur(null);
    try {
      const res = await fetch("/api/projets/choix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projetId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Choix impossible.");
      // Navigation complete : chaque page relit ses donnees avec le
      // nouveau projet. Seules les adresses internes sont suivies.
      window.location.replace(suite && suite.startsWith("/") && !suite.startsWith("//") ? suite : "/");
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Choix impossible.");
      setEnvoi(null);
    }
  }

  const carte =
    "group flex items-center gap-4 rounded-2xl border border-gray-200 bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-gray-300 hover:shadow-md disabled:opacity-60";

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-3xl">
        <div className="text-center">
          <p className="text-[13px] font-medium text-gray-500">{nom ? `Bonjour ${nom}` : "\u00a0"}</p>
          {agente === false ? (
            <>
              <h1 className="mt-1 text-[24px] font-bold text-gray-900">Choisissez un projet</h1>
              <p className="mt-1 text-[13px] text-gray-500">
                L&apos;application s&apos;ouvre sur ce projet. Vous pourrez en changer depuis le menu en haut a droite.
              </p>
            </>
          ) : (
            <h1 className="mt-1 text-[24px] font-bold text-gray-900">Ouverture de l&apos;application...</h1>
          )}
        </div>

        {erreur && (
          <div className="mx-auto mt-6 flex max-w-md items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] text-red-700">
            {erreur}
            <button onClick={() => setEssai((n) => n + 1)} className="flex items-center gap-1 font-medium underline">
              <RefreshCw className="h-3.5 w-3.5" /> Reessayer
            </button>
          </div>
        )}

        {(!projets || agente === null || passeDirectement) && !erreur && (
          <div className="mt-10 flex justify-center text-gray-400">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        )}

        {projets && projets.length === 0 && (
          <div className="mx-auto mt-8 max-w-md rounded-2xl border border-gray-200 bg-white p-6 text-center">
            <p className="text-[14px] font-semibold text-gray-900">Aucun projet ne vous est affecte</p>
            <p className="mt-1 text-[12.5px] text-gray-500">Demandez a un administrateur de vous ajouter a un projet.</p>
            <button
              onClick={signOut}
              disabled={signingOut}
              className="mx-auto mt-4 flex items-center gap-1.5 rounded-lg border border-gray-300 px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50"
            >
              <LogOut className="h-3.5 w-3.5" /> Deconnexion
            </button>
          </div>
        )}

        {projets && projets.length > 0 && agente === false && (
          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {projets.map((p) => (
              <button key={p.id} onClick={() => choisir(p.id)} disabled={envoi !== null} className={carte}>
                <ProjetLogo nom={p.nom} couleur={p.couleur} logo={p.logo} taille={52} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-gray-900">{p.nom}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-gray-500">
                    <span className="h-2 w-2 rounded-full" style={{ background: p.couleur }} />{" "}
                    {p.central ? "Les commandes de tous les projets" : "Ouvrir ce projet"}
                  </span>
                </span>
                {envoi === p.id ? (
                  <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
                ) : (
                  <ArrowRight className="h-4 w-4 text-gray-300 transition-transform group-hover:translate-x-0.5 group-hover:text-gray-600" />
                )}
              </button>
            ))}
            {/* Le projet central fait deja office de "tous les projets". */}
            {projets.length > 1 && !projets.some((p) => p.central) && (
              <button
                onClick={() => choisir(TOUS_LES_PROJETS)}
                disabled={envoi !== null}
                className={`${carte} border-dashed sm:col-span-2`}
              >
                <span className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-gray-900 text-white">
                  <Layers className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-gray-900">Tous les projets</span>
                  <span className="mt-0.5 block text-[12px] text-gray-500">Les commandes et les chiffres de tous vos projets ensemble</span>
                </span>
                {envoi === TOUS_LES_PROJETS ? (
                  <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
                ) : (
                  <ArrowRight className="h-4 w-4 text-gray-300 transition-transform group-hover:translate-x-0.5 group-hover:text-gray-600" />
                )}
              </button>
            )}
          </div>
        )}

        <div className="mt-8 text-center">
          <button onClick={signOut} disabled={signingOut} className="text-[12.5px] font-medium text-gray-400 hover:text-gray-600">
            {signingOut ? "Deconnexion..." : "Se deconnecter"}
          </button>
        </div>
      </div>
    </div>
  );
}

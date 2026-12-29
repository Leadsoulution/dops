"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, FolderKanban, Globe, ImagePlus, Loader2, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import ProjetLogo from "./ProjetLogo";
import Switch from "./Switch";
import SelectDropdown from "./SelectDropdown";
import ConfirmDialog from "./ConfirmDialog";
import { COULEURS_PROJET, type Projet } from "@/lib/projets";

/**
 * Les projets : une boutique, une marque.
 *
 * Chaque source de commandes (une boutique WooCommerce, les
 * formulaires des landing pages) est rattachee a un projet, et ses
 * commandes y entrent toutes seules. Les agentes, elles, gardent un
 * seul espace de confirmation : elles y voient les commandes de tous
 * les projets coches sur leur fiche, dans la page Utilisateurs.
 */

type Source = { type: "woo" | "forms"; id: string; nom: string; detail: string; projetId: string | null };

const carte = "rounded-xl border border-gray-200 bg-white";
const champ =
  "w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] text-gray-800 focus:border-blue-400 focus:outline-none";

async function envoyer<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Erreur inattendue.");
  return data as T;
}

function Pastilles({ valeur, onChange }: { valeur: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {COULEURS_PROJET.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          aria-label={`Couleur ${c}`}
          className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 ${
            valeur === c ? "border-gray-900" : "border-white shadow-[0_0_0_1px_#e5e7eb]"
          }`}
          style={{ background: c }}
        />
      ))}
    </div>
  );
}

/**
 * Le logo d'un projet, a cliquer pour en deposer un nouveau. L'image
 * part dans le stockage des images, et son adresse sur le projet.
 */
function LogoModifiable({
  projet,
  onLogo,
  onErreur,
}: {
  projet: Projet;
  onLogo: (logo: string | null) => Promise<void>;
  onErreur: (message: string) => void;
}) {
  const [envoi, setEnvoi] = useState(false);

  async function deposer(fichier: File) {
    if (fichier.size > 5 * 1024 * 1024) {
      onErreur("Le logo depasse 5 Mo.");
      return;
    }
    setEnvoi(true);
    try {
      const form = new FormData();
      form.append("file", fichier);
      const res = await fetch("/api/uploads", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.file?.url) throw new Error(data.error ?? "Envoi du logo impossible.");
      await onLogo(data.file.url);
    } catch (e) {
      onErreur(e instanceof Error ? e.message : "Envoi du logo impossible.");
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className="group relative shrink-0">
      <label
        className="relative block cursor-pointer"
        title={projet.logo ? "Changer le logo" : "Ajouter un logo"}
      >
        <ProjetLogo nom={projet.nom} couleur={projet.couleur} logo={projet.logo} taille={40} />
        <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100">
          {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
        </span>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          disabled={envoi}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void deposer(f);
          }}
        />
      </label>
      {projet.logo && !envoi && (
        <button
          type="button"
          onClick={() => void onLogo(null)}
          title="Retirer le logo"
          className="absolute -right-1.5 -top-1.5 hidden h-4 w-4 items-center justify-center rounded-full bg-white text-gray-500 shadow ring-1 ring-gray-200 hover:text-red-600 group-hover:flex"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

export default function ProjetsPage() {
  const [projets, setProjets] = useState<Projet[] | null>(null);
  const [commandes, setCommandes] = useState<Record<string, number>>({});
  const [sources, setSources] = useState<Source[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [nom, setNom] = useState("");
  const [couleur, setCouleur] = useState(COULEURS_PROJET[1]);
  const [enCours, setEnCours] = useState(false);
  const [aSupprimer, setASupprimer] = useState<Projet | null>(null);

  const charger = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([
        envoyer<{ projets: Projet[]; commandes: Record<string, number> }>("/api/projets", "GET"),
        envoyer<{ sources: Source[] }>("/api/projets/sources", "GET"),
      ]);
      setProjets(p.projets);
      setCommandes(p.commandes ?? {});
      setSources(s.sources);
      setErreur(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Chargement impossible.");
    }
  }, []);

  useEffect(() => {
    // Premier chargement de la page : l'etat suit la reponse du serveur.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void charger();
  }, [charger]);

  async function action(f: () => Promise<unknown>) {
    setErreur(null);
    try {
      await f();
      await charger();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Erreur inattendue.");
    }
  }

  async function creer() {
    if (!nom.trim()) return;
    setEnCours(true);
    await action(async () => {
      await envoyer("/api/projets", "POST", { nom: nom.trim(), couleur });
      setNom("");
    });
    setEnCours(false);
  }

  const modifier = (id: string, changes: Partial<Projet>) =>
    action(() => envoyer(`/api/projets/${id}`, "PATCH", changes));

  return (
    <div className="scrollbar-hide flex-1 overflow-y-auto bg-gray-50 px-4 py-4 lg:px-6 lg:py-5">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100">
          <FolderKanban className="h-4 w-4 text-gray-600" />
        </div>
        <div>
          <h1 className="text-h1 font-semibold text-gray-900">Projets</h1>
          <p className="text-[12px] text-gray-500">
            Chaque boutique a ses commandes ; les agentes voient celles de leurs projets dans un meme espace.
          </p>
        </div>
      </div>

      {erreur && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[12.5px] text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {erreur}
        </div>
      )}

      {!projets && !erreur && (
        <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white py-16 text-[13px] text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Chargement...
        </div>
      )}

      {projets && (
        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          <div className="space-y-4 xl:col-span-2">
            <div className={carte}>
              <div className="border-b border-gray-100 px-4 py-3">
                <h3 className="text-h3 font-semibold text-gray-900">Vos projets</h3>
                <p className="text-[11.5px] text-gray-500">
                  Cliquez sur le logo pour en deposer un, sur le nom pour le renommer. Un projet desactive garde ses commandes.
                </p>
              </div>
              <ul className="divide-y divide-gray-100">
                {projets.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-auto">
                    <LogoModifiable projet={p} onLogo={(logo) => modifier(p.id, { logo })} onErreur={setErreur} />
                    <input
                      defaultValue={p.nom}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v && v !== p.nom) void modifier(p.id, { nom: v });
                        else e.target.value = p.nom;
                      }}
                      className={`min-w-0 flex-1 rounded-md border border-transparent px-1.5 py-1 text-[13px] font-semibold hover:border-gray-200 focus:border-blue-400 focus:outline-none ${
                        p.actif ? "text-gray-900" : "text-gray-400"
                      }`}
                    />
                    {p.central && (
                      <span
                        title="Regroupe les commandes de tous les projets"
                        className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700"
                      >
                        Central · tous les projets
                      </span>
                    )}
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 font-mono text-[11px] text-gray-600">
                      {(commandes[p.id] ?? 0).toLocaleString("fr-FR")} commandes
                    </span>
                    </div>
                    <div className="flex gap-1">
                      {COULEURS_PROJET.slice(0, 8).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => c !== p.couleur && void modifier(p.id, { couleur: c })}
                          aria-label={`Couleur ${c}`}
                          className={`h-4 w-4 rounded-full ${p.couleur === c ? "ring-2 ring-gray-900 ring-offset-1" : ""}`}
                          style={{ background: c }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-2 text-[12px] text-gray-500">
                      {p.actif ? "Actif" : "Desactive"}
                      <Switch checked={p.actif} onChange={(v) => void modifier(p.id, { actif: v })} label="Projet actif" />
                    </div>
                    {(commandes[p.id] ?? 0) === 0 && (
                      <button
                        onClick={() => setASupprimer(p)}
                        className="rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                        title="Supprimer (seulement sans commande)"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className={carte}>
              <div className="border-b border-gray-100 px-4 py-3">
                <h3 className="text-h3 font-semibold text-gray-900">Sources de commandes</h3>
                <p className="text-[11.5px] text-gray-500">
                  Les nouvelles commandes de chaque source entrent dans le projet choisi. Les commandes deja recues ne bougent pas.
                </p>
              </div>
              <ul className="divide-y divide-gray-100">
                {sources.map((s) => {
                  const actuel = projets.find((p) => p.id === s.projetId);
                  return (
                    <li key={`${s.type}-${s.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-600">
                        {s.type === "woo" ? <ShoppingBag className="h-4 w-4" /> : <Globe className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-gray-900">{s.nom}</p>
                        <p className="text-[11.5px] text-gray-500">{s.detail}</p>
                      </div>
                      <div className="w-full sm:w-56">
                        <SelectDropdown
                          variant="field"
                          pinnedLabel={actuel?.nom ?? "Choisir un projet"}
                          options={projets.map((p) => p.nom)}
                          value={actuel?.nom}
                          onSelect={(v) => {
                            const cible = projets.find((p) => p.nom === v);
                            if (cible && cible.id !== s.projetId) {
                              void action(() =>
                                envoyer("/api/projets/sources", "POST", { type: s.type, id: s.id, projetId: cible.id })
                              );
                            }
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
                <li className="px-4 py-3 text-[11.5px] text-gray-500">
                  Les commandes creees a la main entrent dans le projet choisi par l&apos;agente, parmi les siens.
                </li>
              </ul>
            </div>
          </div>

          <div className={`${carte} h-fit p-4`}>
            <h3 className="text-h3 font-semibold text-gray-900">Nouveau projet</h3>
            <p className="mb-3 text-[11.5px] text-gray-500">Une boutique, une marque.</p>
            <label className="mb-1 block text-[12.5px] text-gray-600">Nom</label>
            <input
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void creer()}
              placeholder="Ex. Elialuxe"
              className={champ}
            />
            <label className="mb-1.5 mt-3 block text-[12.5px] text-gray-600">Couleur</label>
            <Pastilles valeur={couleur} onChange={setCouleur} />
            <button
              onClick={() => void creer()}
              disabled={!nom.trim() || enCours}
              className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg bg-gray-900 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-gray-800 disabled:opacity-50"
            >
              {enCours ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Creer le projet
            </button>
            <p className="mt-3 text-[11.5px] text-gray-500">
              Ensuite : rattachez-lui une source ci-contre, et cochez-le sur la fiche des agentes dans Utilisateurs.
            </p>
          </div>
        </div>
      )}

      {aSupprimer && (
        <ConfirmDialog
          title={`Supprimer ${aSupprimer.nom} ?`}
          message="Ce projet n'a aucune commande. Les agentes qui l'avaient le perdent."
          confirmLabel="Supprimer"
          danger
          onCancel={() => setASupprimer(null)}
          onConfirm={() => {
            const p = aSupprimer;
            setASupprimer(null);
            void action(() => envoyer(`/api/projets/${p.id}`, "DELETE"));
          }}
        />
      )}
    </div>
  );
}

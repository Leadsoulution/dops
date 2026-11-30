"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Settings2,
  RefreshCw,
  Save,
  User,
  Info,
  Loader2,
} from "lucide-react";
import ConfirmationHome from "./ConfirmationHome";
import ConfirmDialog from "./ConfirmDialog";
import { useTeamStats } from "./useTeamStats";
import Toggle from "./Toggle";
import SelectDropdown from "./SelectDropdown";
import RuleList from "./RuleList";
import DateRuleList from "./DateRuleList";
import {
  rebalanceModes,
  sourceKeyOptions,
  regionOptions,
  type AssignedRule,
} from "./confirmation-data";
import {
  CONFIG_PAR_DEFAUT,
  type ConfigAssignation,
  type RegleDate,
} from "@/lib/assignment/config";

const modeDescriptions: Record<string, string> = {
  "Par pourcentage":
    "Repartissez les nouvelles assignations entre les agents actifs avec des poids.",
  "Par date":
    "Faites correspondre la date de la commande. Chaque regle couvre une periode — a partir d'un jour, jusqu'a un jour, ou entre les deux — et designe l'agent qui recoit ces commandes.",
  "Par produit":
    "Faites correspondre le produit selectionne au catalogue admin. La regle assignera d'utiliser l'id du produit correspondant. Chaque produit cible peut avoir un agent qui recoit les commandes correspondantes.",
  "Par source":
    "Faites correspondre la source ou le nom de source enregistre sur les commandes entrantes. Chaque regle cible une seule source qui pointe vers un seul agent.",
  "Par region":
    "Faites correspondre la ville ou region enregistree sur les commandes entrantes. Chaque regle cible une ville ou region personnalisee.",
  Manuel:
    "Aucune assignation automatique n'est appliquee dans ce mode. Chaque commande doit etre assignee manuellement depuis Leads & Commandes.",
};

const SANS_SECOURS = "Aucun agent de secours";

/** Poids d'un agent dont le reglage ne dit rien encore. */
const POIDS_PAR_DEFAUT = 10;

type ResultatDispatch = {
  candidates: number;
  attribuees: number;
  parAgent: Record<string, number>;
  sansRegle: number;
  mode: string;
};

export default function ConfirmationPage() {
  const [activeTab, setActiveTab] = useState<"performance" | "parametres">(
    "performance"
  );

  /*
   * Le reglage vit en base, pas dans la page.
   *
   * Tant qu'il n'etait que dans l'etat du navigateur, chaque
   * rafraichissement le remettait a zero et rien ne s'appliquait jamais
   * aux commandes : l'ecran montrait des regles que personne ne lisait.
   */
  const [config, setConfig] = useState<ConfigAssignation>(CONFIG_PAR_DEFAUT);
  const [chargement, setChargement] = useState(true);
  const [enregistrement, setEnregistrement] = useState(false);
  const [modifie, setModifie] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(
    null
  );
  const [apercu, setApercu] = useState<ResultatDispatch | null>(null);
  const [dispatchEnCours, setDispatchEnCours] = useState(false);
  const [produits, setProduits] = useState<{ name: string; ref?: string }[]>([]);

  const maj = useCallback((champs: Partial<ConfigAssignation>) => {
    setConfig((prev) => ({ ...prev, ...champs }));
    setModifie(true);
    setMessage(null);
  }, []);

  useEffect(() => {
    let annule = false;
    fetch("/api/assignation")
      .then((r) => r.json())
      .then((data) => {
        if (annule || !data?.config) return;
        setConfig(data.config as ConfigAssignation);
      })
      .catch(() => {})
      .finally(() => {
        if (!annule) setChargement(false);
      });
    return () => {
      annule = true;
    };
  }, []);

  /*
   * Le catalogue reel, et non une liste d'exemples : une regle qui
   * nomme un produit absent du catalogue ne correspond a aucune
   * commande, et se tait au lieu de se plaindre.
   */
  useEffect(() => {
    if (activeTab !== "parametres" || produits.length > 0) return;
    let annule = false;
    fetch("/api/products")
      .then((r) => r.json())
      .then((data) => {
        if (annule || !Array.isArray(data?.products)) return;
        setProduits(
          (data.products as { name: string; forcelogRef?: string }[])
            .map((p) => ({ name: p.name, ref: p.forcelogRef || undefined }))
            .sort((a, b) => a.name.localeCompare(b.name, "fr"))
        );
      })
      .catch(() => {});
    return () => {
      annule = true;
    };
  }, [activeTab, produits.length]);

  // Les regles d'assignation nomment des agents : on lit l'equipe sur
  // tout l'historique, la liste des comptes ne dependant pas d'une
  // periode.
  const { stats } = useTeamStats({ label: "Maximum", custom: null });
  const agentList = stats?.agents ?? [];
  const agentNames = agentList.map((a) => a.name);

  const poidsDe = (name: string) => config.poids[name] ?? POIDS_PAR_DEFAUT;

  const totalWeight = agentNames.reduce((sum, name) => sum + poidsDe(name), 0);
  const weightedRules = agentList.map((agent) => ({
    name: agent.name,
    avatarColor: agent.avatarColor,
    weight: poidsDe(agent.name),
    percent:
      totalWeight > 0 ? Math.round((poidsDe(agent.name) / totalWeight) * 100) : 0,
  }));
  const totalPercent = weightedRules.reduce((sum, r) => sum + r.percent, 0);

  function resetWeights() {
    maj({
      poids: Object.fromEntries(
        agentNames.map((name) => [name, POIDS_PAR_DEFAUT])
      ),
    });
  }

  function toggleExcluded(name: string) {
    maj({
      exclus: config.exclus.includes(name)
        ? config.exclus.filter((n) => n !== name)
        : [...config.exclus, name],
    });
  }

  /**
   * Ce qui part en base.
   *
   * Les poids affiches par defaut sont rendus explicites : sans cela le
   * serveur recevrait un reglage vide la ou l'ecran annonce 25% chacun.
   */
  function configAEnregistrer(): ConfigAssignation {
    return {
      ...config,
      poids: Object.fromEntries(agentNames.map((name) => [name, poidsDe(name)])),
    };
  }

  async function enregistrer() {
    setEnregistrement(true);
    setMessage(null);
    try {
      const res = await fetch("/api/assignation", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: configAEnregistrer() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Enregistrement refuse.");
      setConfig(data.config as ConfigAssignation);
      setModifie(false);
      setMessage({ ok: true, texte: "Reglage enregistre." });
    } catch (error) {
      setMessage({
        ok: false,
        texte: error instanceof Error ? error.message : "Erreur inattendue.",
      });
    } finally {
      setEnregistrement(false);
    }
  }

  /** Calcule le dispatch sans rien ecrire, et ouvre la confirmation. */
  async function preparerDispatch() {
    setDispatchEnCours(true);
    setMessage(null);
    try {
      const res = await fetch("/api/assignation/appliquer?apercu=1", {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Calcul impossible.");
      setApercu(data as ResultatDispatch);
    } catch (error) {
      setMessage({
        ok: false,
        texte: error instanceof Error ? error.message : "Erreur inattendue.",
      });
    } finally {
      setDispatchEnCours(false);
    }
  }

  async function lancerDispatch() {
    setDispatchEnCours(true);
    try {
      const res = await fetch("/api/assignation/appliquer", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Dispatch impossible.");
      const resultat = data as ResultatDispatch;
      const detail = Object.entries(resultat.parAgent)
        .map(([agent, n]) => `${agent} ${n}`)
        .join(" · ");
      setMessage({
        ok: true,
        texte:
          `${resultat.attribuees} commande(s) attribuee(s)` +
          (detail ? ` — ${detail}` : "") +
          (resultat.sansRegle > 0
            ? `. ${resultat.sansRegle} sans regle correspondante.`
            : "."),
      });
    } catch (error) {
      setMessage({
        ok: false,
        texte: error instanceof Error ? error.message : "Erreur inattendue.",
      });
    } finally {
      setApercu(null);
      setDispatchEnCours(false);
    }
  }

  const productOptions = produits.map((p) => ({
    label: p.name,
    sublabel: p.ref,
  }));
  const sourceOptions = sourceKeyOptions.map((s) => ({ label: s }));
  const regionSelectOptions = regionOptions.map((r) => ({ label: r }));
  const activeMode = config.mode;

  return (
    <div className="scrollbar-hide flex-1 overflow-y-auto bg-gray-50 px-4 py-4 lg:px-6 lg:py-5">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100">
            <Settings2 className="h-4 w-4 text-gray-600" />
          </div>
          <div>
            <h1 className="text-h1 font-semibold text-gray-900">
              Gestion de la confirmation
            </h1>
            <p className="text-[13px] text-gray-500">
              Configurez les regles d&apos;assignation et suivez la performance
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={preparerDispatch}
            disabled={
              chargement ||
              dispatchEnCours ||
              modifie ||
              activeMode === "Manuel"
            }
            title={
              modifie
                ? "Enregistrez le reglage avant de l'appliquer"
                : activeMode === "Manuel"
                  ? "Aucune regle a appliquer en mode Manuel"
                  : "Appliquer le reglage aux commandes non assignees"
            }
            className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:text-gray-400 disabled:opacity-60"
          >
            {dispatchEnCours ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Reequilibrer
          </button>
          <button
            onClick={enregistrer}
            disabled={chargement || enregistrement || !modifie}
            className="flex items-center gap-1.5 rounded-lg bg-gray-900 px-3.5 py-2 text-[13px] font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500"
          >
            {enregistrement ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Enregistrer
          </button>
        </div>
      </div>

      <div className="mb-5 flex items-center gap-6 border-b border-gray-200">
        <button
          onClick={() => setActiveTab("performance")}
          className={`whitespace-nowrap border-b-2 pb-2.5 text-[13.5px] transition-colors ${
            activeTab === "performance"
              ? "border-gray-900 font-semibold text-gray-900"
              : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Performance agents
        </button>
        <button
          onClick={() => setActiveTab("parametres")}
          className={`whitespace-nowrap border-b-2 pb-2.5 text-[13.5px] transition-colors ${
            activeTab === "parametres"
              ? "border-gray-900 font-semibold text-gray-900"
              : "border-transparent text-gray-500 hover:text-gray-700"
          }`}
        >
          Parametres
        </button>
      </div>

      {message && (
        <div
          className={`mb-4 max-w-3xl rounded-lg px-3.5 py-2.5 text-[12.5px] ${
            message.ok
              ? "bg-emerald-50 text-emerald-700"
              : "bg-red-50 text-red-600"
          }`}
        >
          {message.texte}
        </div>
      )}

      {activeTab === "performance" ? (
        <ConfirmationHome />
      ) : (
        <div className="max-w-3xl space-y-6">
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold tracking-wide text-gray-500">
                  MODE ACTIF &mdash; {activeMode.toUpperCase()}
                </p>
                <p className="mt-1 text-[12.5px] text-gray-500">
                  {modeDescriptions[activeMode]}
                </p>
              </div>
              <div className="w-full shrink-0 sm:w-52">
                <SelectDropdown
                  variant="field"
                  pinnedLabel={rebalanceModes[0]}
                  options={[...rebalanceModes]}
                  value={activeMode}
                  onSelect={(mode) =>
                    maj({ mode: mode as ConfigAssignation["mode"] })
                  }
                />
              </div>
            </div>

            {activeMode === "Par pourcentage" && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[13px] font-semibold text-gray-800">
                    Regles pour ce mode
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      disabled
                      title="Bientot disponible"
                      className="cursor-not-allowed rounded-md border border-gray-300 bg-white px-3 py-1.5 text-[12px] font-medium text-gray-400 opacity-60"
                    >
                      Expliquer
                    </button>
                    <button
                      onClick={resetWeights}
                      className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-[12px] font-medium text-gray-700 hover:bg-gray-50"
                    >
                      Reinitialiser
                    </button>
                  </div>
                </div>
                <div className="space-y-3">
                  {weightedRules.map((rule) => (
                    <div key={rule.name} className="flex items-center gap-3">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white ${rule.avatarColor}`}
                      >
                        {rule.name.charAt(0).toUpperCase()}
                      </span>
                      <span className="w-32 shrink-0 truncate text-[12.5px] text-gray-700">
                        {rule.name}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={30}
                        value={rule.weight}
                        onChange={(e) =>
                          maj({
                            poids: {
                              ...Object.fromEntries(
                                agentNames.map((n) => [n, poidsDe(n)])
                              ),
                              [rule.name]: Number(e.target.value),
                            },
                          })
                        }
                        className="h-1.5 flex-1 cursor-pointer accent-gray-900"
                      />
                      <span className="w-6 shrink-0 text-right font-mono text-[12.5px] text-gray-500">
                        {rule.weight}
                      </span>
                      <span className="w-10 shrink-0 text-right font-mono text-[12.5px] font-medium text-gray-700">
                        {rule.percent}%
                      </span>
                    </div>
                  ))}
                  <div
                    className={`mt-3 rounded-lg px-3 py-2 text-center text-[12.5px] font-medium ${
                      totalPercent === 100
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    <span className="font-mono">{totalPercent}%</span> &middot; Total reparti
                  </div>
                </div>
              </div>
            )}

            {activeMode === "Par date" && (
              <DateRuleList
                rules={config.reglesDate}
                onChange={(reglesDate: RegleDate[]) => maj({ reglesDate })}
                agents={agentNames}
              />
            )}

            {activeMode === "Par produit" && (
              <RuleList
                rules={config.reglesProduit}
                onChange={(reglesProduit: AssignedRule[]) =>
                  maj({ reglesProduit })
                }
                options={productOptions}
                agents={agentNames}
                emptyText="Aucune regle pour ce mode"
                searchPlaceholder="Selectionner une valeur"
              />
            )}

            {activeMode === "Par source" && (
              <RuleList
                rules={config.reglesSource}
                onChange={(reglesSource: AssignedRule[]) => maj({ reglesSource })}
                options={sourceOptions}
                agents={agentNames}
                emptyText="Aucune regle pour ce mode"
                searchPlaceholder="Selectionner une valeur"
              />
            )}

            {activeMode === "Par region" && (
              <RuleList
                rules={config.reglesRegion}
                onChange={(reglesRegion: AssignedRule[]) => maj({ reglesRegion })}
                options={regionSelectOptions}
                agents={agentNames}
                emptyText="Aucune regle pour ce mode"
                searchPlaceholder="Selectionner une valeur"
              />
            )}

            {activeMode === "Manuel" && (
              <div className="flex items-start gap-2.5 rounded-lg border border-dashed border-gray-200 bg-gray-50 px-3 py-4">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
                <p className="text-[12.5px] text-gray-500">
                  {modeDescriptions.Manuel}
                </p>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="mb-1 text-[13px] font-semibold text-gray-800">
              Regles automatiques
            </p>
            <div className="divide-y divide-gray-100">
              <Toggle
                checked={config.autoAssign}
                onChange={() => maj({ autoAssign: !config.autoAssign })}
                label="Auto-assignation"
                description="Assigner automatiquement les nouveaux leads"
              />
              <Toggle
                checked={config.autoReassign}
                onChange={() => maj({ autoReassign: !config.autoReassign })}
                label="Reassignation automatique des non-reponses"
                description="Controle le retour en file, la limite de tentatives et le transfert entre agents"
              />
            </div>

            {config.autoReassign && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-gray-200 p-3">
                  <label className="mb-1 block text-[12px] font-medium text-gray-600">
                    Retour en file
                  </label>
                  <input
                    type="number"
                    value={config.retourEnFile}
                    onChange={(e) =>
                      maj({ retourEnFile: Number(e.target.value) })
                    }
                    className="w-full rounded-md border border-gray-200 px-2.5 py-1.5 text-[13px] text-gray-800 focus:border-blue-400 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-gray-400">
                    Temps avant qu&apos;une commande soit remise en file si
                    l&apos;agent ne repond pas
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 p-3">
                  <label className="mb-1 block text-[12px] font-medium text-gray-600">
                    Tentatives agent
                  </label>
                  <input
                    type="number"
                    value={config.tentatives}
                    onChange={(e) => maj({ tentatives: Number(e.target.value) })}
                    className="w-full rounded-md border border-gray-200 px-2.5 py-1.5 text-[13px] text-gray-800 focus:border-blue-400 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-gray-400">
                    Nombre de tentatives de contact par agent avant de
                    reassigner
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 p-3">
                  <label className="mb-1 block text-[12px] font-medium text-gray-600">
                    Transfert equipe
                  </label>
                  <input
                    type="number"
                    value={config.transfert}
                    onChange={(e) => maj({ transfert: Number(e.target.value) })}
                    className="w-full rounded-md border border-gray-200 px-2.5 py-1.5 text-[13px] text-gray-800 focus:border-blue-400 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-gray-400">
                    Temps de passage au groupe suivant apres plusieurs
                    tentatives
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="text-[13px] font-semibold text-gray-800">
              Agents exclus de la reassignation
            </p>
            <p className="mb-3 text-[12px] text-gray-500">
              Les agents coches ne recevront pas de leads reassignes
              automatiquement entre agents
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              {agentNames.map((name) => (
                <label
                  key={name}
                  className="flex items-center gap-2 text-[12.5px] text-gray-700"
                >
                  <input
                    type="checkbox"
                    checked={config.exclus.includes(name)}
                    onChange={() => toggleExcluded(name)}
                    className="h-3.5 w-3.5 rounded border-gray-300"
                  />
                  <span className="truncate">{name}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="text-[13px] font-semibold text-gray-800">
              Agents qui voient toutes les commandes
            </p>
            <p className="mb-3 text-[12px] text-gray-500">
              Les agents coches lisent l&apos;ensemble des commandes, comme un
              administrateur. Les autres ne voient que celles des periodes ou
              ils travaillent, et celles de leurs collegues sur ces periodes.
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              {agentNames.map((name) => (
                <label
                  key={name}
                  className="flex items-center gap-2 text-[12.5px] text-gray-700"
                >
                  <input
                    type="checkbox"
                    checked={config.voientTout.includes(name)}
                    onChange={() =>
                      maj({
                        voientTout: config.voientTout.includes(name)
                          ? config.voientTout.filter((n) => n !== name)
                          : [...config.voientTout, name],
                      })
                    }
                    className="h-3.5 w-3.5 rounded border-gray-300"
                  />
                  <span className="truncate">{name}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <Toggle
              checked={config.dedup}
              onChange={() => maj({ dedup: !config.dedup })}
              label="Detection de doublons"
              description="Marquer les leads en doublon automatiquement"
            />
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-gray-800">
              <User className="h-3.5 w-3.5 text-gray-400" />
              Agent de secours
            </p>
            <p className="mb-3 text-[12px] text-gray-500">
              Utilise cet agent systematiquement si aucune regle ne
              correspond ou si aucun agent n&apos;est configure
            </p>
            <SelectDropdown
              variant="field"
              pinnedLabel={SANS_SECOURS}
              options={[SANS_SECOURS, ...agentNames]}
              value={config.secours || SANS_SECOURS}
              onSelect={(nom) =>
                maj({ secours: nom === SANS_SECOURS ? "" : nom })
              }
            />
          </div>
        </div>
      )}

      {apercu && (
        <ConfirmDialog
          title="Repartir les commandes non assignees"
          message={
            apercu.attribuees === 0 ? (
              <>
                Aucune des{" "}
                <span className="font-mono">{apercu.candidates}</span> commandes
                sans proprietaire ne correspond au mode{" "}
                <span className="font-medium">{apercu.mode}</span>. Rien ne sera
                modifie.
              </>
            ) : (
              <>
                <span className="font-mono">{apercu.attribuees}</span> commande
                {apercu.attribuees > 1 ? "s" : ""} sur{" "}
                <span className="font-mono">{apercu.candidates}</span> vont etre
                attribuees selon le mode{" "}
                <span className="font-medium">{apercu.mode}</span> :
                <span className="mt-2 block text-gray-700">
                  {Object.entries(apercu.parAgent)
                    .map(([agent, n]) => `${agent} : ${n}`)
                    .join(" · ")}
                </span>
                {apercu.sansRegle > 0 && (
                  <span className="mt-2 block">
                    <span className="font-mono">{apercu.sansRegle}</span> ne
                    correspondent a aucune regle et resteront sans
                    proprietaire.
                  </span>
                )}
                <span className="mt-2 block">
                  Les commandes deja assignees ne sont pas touchees.
                </span>
              </>
            )
          }
          confirmLabel={
            apercu.attribuees === 0 ? "Fermer" : "Repartir les commandes"
          }
          pending={dispatchEnCours}
          onConfirm={() =>
            apercu.attribuees === 0 ? setApercu(null) : lancerDispatch()
          }
          onCancel={() => setApercu(null)}
        />
      )}
    </div>
  );
}

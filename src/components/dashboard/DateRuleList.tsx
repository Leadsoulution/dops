"use client";

import { Plus, Trash2 } from "lucide-react";
import SelectDropdown from "./SelectDropdown";
import type { RegleDate } from "@/lib/assignment/config";

/**
 * Ce qu'annonce le bouton d'une regle.
 *
 * Le nom tant qu'il n'y en a qu'un : "2 agentes" ferait chercher
 * lesquelles pour la moitie des regles.
 */
function libelleAgents(noms: string[]): string {
  if (noms.length === 0) return "Choisir une agente";
  if (noms.length <= 2) return noms.join(", ");
  return `${noms.length} agentes`;
}

/**
 * Les regles "telle periode revient a telles personnes".
 *
 * Les deux bornes sont incluses, et une seule suffit : "a partir du
 * 1er decembre" est la demande courante, et obliger a fixer une fin
 * forcerait a revenir changer la date tous les mois.
 */
export default function DateRuleList({
  rules,
  onChange,
  agents,
}: {
  rules: RegleDate[];
  onChange: (rules: RegleDate[]) => void;
  agents: string[];
}) {
  function addRule() {
    onChange([
      ...rules,
      {
        id: `d${Date.now()}`,
        du: new Date().toISOString().slice(0, 10),
        au: "",
        agents: agents[0] ? [agents[0]] : [],
      },
    ]);
  }

  function patch(id: string, champ: Partial<RegleDate>) {
    onChange(rules.map((r) => (r.id === id ? { ...r, ...champ } : r)));
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[13px] font-semibold text-gray-800">
          Regles pour ce mode
        </p>
        <button
          onClick={addRule}
          disabled={agents.length === 0}
          className="flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-[12px] font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Ajouter une periode
        </button>
      </div>

      {rules.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-200 py-10 text-center text-[12.5px] text-gray-400">
          Aucune regle pour ce mode
        </div>
      ) : (
        <div className="space-y-2">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-100 px-3 py-2"
            >
              <span className="text-[12px] text-gray-500">Du</span>
              <input
                type="date"
                value={rule.du}
                onChange={(e) => patch(rule.id, { du: e.target.value })}
                className="rounded-md border border-gray-200 px-2 py-1.5 text-[12.5px] text-gray-800 focus:border-blue-400 focus:outline-none"
              />
              <span className="text-[12px] text-gray-500">au</span>
              <input
                type="date"
                value={rule.au}
                onChange={(e) => patch(rule.id, { au: e.target.value })}
                className="rounded-md border border-gray-200 px-2 py-1.5 text-[12.5px] text-gray-800 focus:border-blue-400 focus:outline-none"
              />
              <span className="text-[11px] text-gray-400">
                {rule.au ? "" : "(sans fin)"}
              </span>
              <div className="ml-auto flex shrink-0 items-center gap-1.5">
                <div className="w-48">
                  <SelectDropdown
                    multi
                    variant="field"
                    pinnedLabel={libelleAgents(rule.agents)}
                    allLabel="Aucune agente"
                    options={agents}
                    multiValue={rule.agents}
                    onMultiChange={(noms) => patch(rule.id, { agents: noms })}
                  />
                </div>
                <button
                  onClick={() => onChange(rules.filter((r) => r.id !== rule.id))}
                  className="rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
          <p className="pt-1 text-[11px] text-gray-400">
            Les regles sont lues de haut en bas : la premiere periode qui
            contient la date de la commande l&apos;emporte. Plusieurs
            agentes sur une meme periode se la partagent a parts egales.
          </p>
        </div>
      )}
    </div>
  );
}

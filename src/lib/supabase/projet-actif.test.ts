import { beforeEach, describe, expect, it, vi } from "vitest";

let cookie: string | undefined;
let portee: unknown;
let profil: unknown;

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie === undefined ? undefined : { value: cookie }) }),
}));
vi.mock("./portee", () => ({ porteeCourante: async () => portee }));
vi.mock("./auth", () => ({ getSessionProfile: async () => profil }));

import { porteeActive, projetChoisi, projetsAffiches } from "./projet-actif";

beforeEach(() => {
  cookie = undefined;
  portee = null;
  profil = null;
});

describe("le projet choisi a l'entree", () => {
  it("sans choix ou avec 'tous', ne filtre rien", async () => {
    expect(await projetChoisi()).toBeNull();
    cookie = "tous";
    expect(await projetChoisi()).toBeNull();
  });

  it("resserre un administrateur sur le projet choisi", async () => {
    cookie = "P1";
    expect(await porteeActive()).toEqual({ agents: null, projets: ["P1"] });
  });

  it("garde le groupe d'une agente et ne retient que son projet choisi", async () => {
    cookie = "P2";
    portee = { agents: ["Ghizlan"], projets: ["P1", "P2"] };
    expect(await porteeActive()).toEqual({ agents: ["Ghizlan"], projets: ["P2"] });
  });

  it("n'ouvre rien a une agente qui choisirait un projet qui n'est pas le sien", async () => {
    cookie = "P9";
    portee = { agents: ["Ghizlan"], projets: ["P1"] };
    expect(await porteeActive()).toEqual({ agents: ["Ghizlan"], projets: [] });
    profil = { role: "Agent", projets: ["P1"] };
    expect(await projetsAffiches()).toEqual([]);
  });

  it("affiche les chiffres de tous les projets d'une agente sans choix", async () => {
    profil = { role: "Agent", projets: ["P1", "P2"] };
    expect(await projetsAffiches()).toEqual(["P1", "P2"]);
    profil = { role: "Admin", projets: [] };
    expect(await projetsAffiches()).toBeNull();
  });
});

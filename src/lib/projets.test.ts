import { describe, expect, it } from "vitest";
import { estCouleur, projetDeLaSource, projetParDefaut, projetsCouverts } from "./projets";

const P = (id: string, actif = true) => ({ id, nom: id, couleur: "#2563eb", actif });

describe("projetDeLaSource", () => {
  it("garde le projet d'une source s'il existe", () => {
    expect(projetDeLaSource("b", [P("a"), P("b")])).toBe("b");
  });
  it("ignore un projet supprime ou une valeur fantaisiste", () => {
    expect(projetDeLaSource("z", [P("a")])).toBeUndefined();
    expect(projetDeLaSource(42, [P("a")])).toBeUndefined();
    expect(projetDeLaSource(undefined, [P("a")])).toBeUndefined();
  });
});

describe("projetParDefaut", () => {
  it("prend le premier projet actif, comme la base", () => {
    expect(projetParDefaut([P("a", false), P("b"), P("c")])).toBe("b");
  });
  it("se rabat sur le premier quand aucun n'est actif", () => {
    expect(projetParDefaut([P("a", false)])).toBe("a");
    expect(projetParDefaut([])).toBeUndefined();
  });
});

describe("estCouleur", () => {
  it("n'accepte qu'une couleur #rrggbb", () => {
    expect(estCouleur("#16a34a")).toBe(true);
    expect(estCouleur("red")).toBe(false);
    expect(estCouleur("#fff")).toBe(false);
  });
});

describe("projetsCouverts", () => {
  const tous = [{ ...P("loora"), central: true }, P("carolina"), P("autre")];
  it("le projet central couvre tous les projets", () => {
    expect(projetsCouverts(["loora"], tous)).toEqual(["loora", "carolina", "autre"]);
  });
  it("un autre projet ne couvre que lui-meme", () => {
    expect(projetsCouverts(["carolina"], tous)).toEqual(["carolina"]);
    expect(projetsCouverts([], tous)).toEqual([]);
  });
  it("sans projet central, rien ne s'etend", () => {
    expect(projetsCouverts(["a"], [P("a"), P("b")])).toEqual(["a"]);
  });
});

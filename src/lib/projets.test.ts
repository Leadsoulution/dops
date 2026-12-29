import { describe, expect, it } from "vitest";
import {
  estCouleur,
  lireBascule,
  projetALaDate,
  projetDeLaSource,
  projetParDefaut,
  projetsCouverts,
  whatsappDuProjet,
} from "./projets";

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

describe("projetALaDate", () => {
  const projets = [{ id: "loora" }, { id: "carolina" }];
  const bascule = { projetId: "carolina", depuis: "2027-01-01" };

  it("garde le projet de la source avant la date", () => {
    expect(projetALaDate("2026-12-31T23:59:00", "loora", bascule, projets)).toBe("loora");
  });

  it("passe au projet de la bascule a partir du jour meme", () => {
    expect(projetALaDate("2027-01-01T00:00:05", "loora", bascule, projets)).toBe("carolina");
    expect(projetALaDate("2027-03-10T12:00:00", "loora", bascule, projets)).toBe("carolina");
  });

  it("ignore une bascule vers un projet disparu", () => {
    expect(
      projetALaDate("2027-02-01T10:00:00", "loora", { projetId: "x", depuis: "2027-01-01" }, projets)
    ).toBe("loora");
  });

  it("sans bascule, rien ne change", () => {
    expect(projetALaDate("2027-02-01T10:00:00", "loora", undefined, projets)).toBe("loora");
  });
});

describe("lireBascule", () => {
  it("n'accepte qu'un projet et un jour valides", () => {
    expect(lireBascule({ projetId: "p", depuis: "2027-01-01" })).toEqual({ projetId: "p", depuis: "2027-01-01" });
    expect(lireBascule({ projetId: "p", depuis: "01/01/2027" })).toBeUndefined();
    expect(lireBascule(null)).toBeUndefined();
  });
});

describe("whatsappDuProjet", () => {
  it("prend l'application du projet, WhatsApp a defaut", () => {
    const projets = [
      { id: "a", nom: "A", couleur: "#000000", actif: true, whatsappApp: "business" as const },
      { id: "b", nom: "B", couleur: "#000000", actif: true },
    ];
    expect(whatsappDuProjet("a", projets)).toBe("business");
    expect(whatsappDuProjet("b", projets)).toBe("whatsapp");
    expect(whatsappDuProjet(undefined, projets)).toBe("whatsapp");
  });
});

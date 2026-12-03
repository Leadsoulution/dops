#!/usr/bin/env python3
"""Recupere les fichiers d'un bucket Supabase Storage dans une archive.

Les images produits ne sont pas dans Postgres : le dump de la base ne
contient que leurs fiches. Sans ce script, une restauration rendrait
des produits aux images cassees.

N'utilise que la bibliotheque standard : rien a installer sur le VPS.
"""

import argparse
import json
import os
import pathlib
import sys
import tarfile
import tempfile
import urllib.error
import urllib.request

DELAI = 30


def appeler(url, cle, methode="GET", corps=None):
    donnees = json.dumps(corps).encode() if corps is not None else None
    requete = urllib.request.Request(url, data=donnees, method=methode)
    requete.add_header("Authorization", f"Bearer {cle}")
    requete.add_header("apikey", cle)
    if donnees is not None:
        requete.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(requete, timeout=DELAI) as reponse:
        return reponse.read()


def lister(base, cle, bucket, prefixe=""):
    """Rend les chemins des fichiers du bucket, dossiers compris."""
    chemins = []
    decalage = 0
    while True:
        brut = appeler(
            f"{base}/storage/v1/object/list/{bucket}",
            cle,
            "POST",
            {
                "prefix": prefixe,
                "limit": 100,
                "offset": decalage,
                "sortBy": {"column": "name", "order": "asc"},
            },
        )
        lot = json.loads(brut)
        if not lot:
            break
        for entree in lot:
            nom = entree.get("name") or ""
            chemin = f"{prefixe}{nom}" if prefixe else nom
            # Un dossier n'a pas d'identifiant : on descend dedans.
            if entree.get("id") is None:
                chemins.extend(lister(base, cle, bucket, f"{chemin}/"))
            else:
                chemins.append(chemin)
        if len(lot) < 100:
            break
        decalage += len(lot)
    return chemins


def sain(chemin):
    """Refuse un nom qui sortirait du dossier d'extraction."""
    if not chemin or chemin.startswith("/") or "\\" in chemin:
        return False
    return ".." not in pathlib.PurePosixPath(chemin).parts


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--url", required=True, help="URL du projet Supabase")
    a.add_argument("--cle", required=True, help="cle secrete (service role)")
    a.add_argument("--bucket", required=True)
    a.add_argument("--vers", required=True, help="archive .tar.gz a ecrire")
    o = a.parse_args()

    base = o.url.rstrip("/")

    try:
        chemins = lister(base, o.cle, o.bucket)
    except urllib.error.HTTPError as e:
        print(f"images : impossible de lister le bucket ({e.code})", file=sys.stderr)
        return 1
    except OSError as e:
        print(f"images : {o.bucket} injoignable ({e})", file=sys.stderr)
        return 1

    if not chemins:
        print(f"images : le bucket {o.bucket} est vide, pas d'archive")
        return 0

    ecartes = [c for c in chemins if not sain(c)]
    chemins = [c for c in chemins if sain(c)]
    for c in ecartes:
        print(f"images : nom refuse, ignore : {c!r}", file=sys.stderr)

    partiel = o.vers + ".partiel"
    recuperes = 0
    octets = 0
    manques = []

    with tempfile.TemporaryDirectory() as travail:
        for chemin in chemins:
            cible = os.path.join(travail, *chemin.split("/"))
            os.makedirs(os.path.dirname(cible), exist_ok=True)
            adresse = f"{base}/storage/v1/object/{o.bucket}/" + urllib.request.quote(chemin)
            try:
                contenu = appeler(adresse, o.cle)
            except (urllib.error.HTTPError, OSError) as e:
                manques.append(f"{chemin} ({e})")
                continue
            with open(cible, "wb") as f:
                f.write(contenu)
            recuperes += 1
            octets += len(contenu)

        if recuperes == 0:
            print("images : aucun fichier n'a pu etre telecharge", file=sys.stderr)
            return 1

        with tarfile.open(partiel, "w:gz") as archive:
            archive.add(travail, arcname=o.bucket)

    os.replace(partiel, o.vers)
    print(f"images : {recuperes}/{len(chemins)} fichier(s), {octets / 1024:.0f} Kio")
    for m in manques:
        print(f"images : non recupere : {m}", file=sys.stderr)
    return 1 if manques else 0


if __name__ == "__main__":
    sys.exit(main())

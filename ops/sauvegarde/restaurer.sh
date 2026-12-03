#!/usr/bin/env bash
#
# Relit une sauvegarde produite par sauvegarder.sh.
#
# Trois usages, du plus courant au plus rare :
#
#   ./restaurer.sh --lister donnees-2026-12-03.dump
#       Montre ce que contient la sauvegarde. Ne touche a rien.
#
#   ./restaurer.sh --table leads donnees-2026-12-03.dump
#       Extrait les lignes d'une seule table dans un fichier .sql que
#       tu peux lire, couper, et rejouer a la main. C'est le geste pour
#       recuperer une commande supprimee par erreur. Ne touche a rien
#       non plus : ca ecrit juste un fichier.
#
#   ./restaurer.sh --tout donnees-2026-12-03.dump --vers-base "postgresql://..."
#       Restaure l'ensemble dans UNE AUTRE base. Jamais dans la base de
#       production : on restaure ailleurs, on verifie, puis on bascule
#       l'application. Demande une confirmation tapee a la main.

set -Eeuo pipefail

usage() { sed -n '2,24p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-1}"; }

ACTION=""
TABLE=""
DUMP=""
VERS=""
VERS_BASE=""

while [ $# -gt 0 ]; do
  case "$1" in
    --lister)     ACTION=lister ;;
    --table)      ACTION=table; TABLE="${2:?--table attend un nom de table}"; shift ;;
    --tout)       ACTION=tout ;;
    --vers)       VERS="${2:?--vers attend un chemin}"; shift ;;
    --vers-base)  VERS_BASE="${2:?--vers-base attend une chaine de connexion}"; shift ;;
    -h|--help)    usage 0 ;;
    -*)           echo "Option inconnue : $1" >&2; usage ;;
    *)            DUMP="$1" ;;
  esac
  shift
done

[ -n "$ACTION" ] || { echo "Precise --lister, --table ou --tout." >&2; usage; }
[ -n "$DUMP" ] || { echo "Precise le fichier de sauvegarde." >&2; usage; }
[ -r "$DUMP" ] || { echo "Sauvegarde illisible : $DUMP" >&2; exit 2; }

command -v pg_restore >/dev/null || { echo "pg_restore absent. Lance installer.sh." >&2; exit 2; }

case "$ACTION" in

lister)
  echo "=== $DUMP"
  echo "    $(stat -c %s "$DUMP" | numfmt --to=iec 2>/dev/null || stat -c %s "$DUMP") , modifie le $(date -r "$DUMP" '+%F %T')"
  echo
  echo "Tables contenues :"
  pg_restore --list "$DUMP" \
    | awk '/TABLE DATA/ { print "  " $(NF-2) "." $(NF-1) }' \
    | sort -u
  echo
  MANIFESTE="$(dirname "$DUMP")/manifeste-$(basename "$DUMP" | sed -E 's/^[a-z]+-//; s/\.dump$//').txt"
  if [ -r "$MANIFESTE" ]; then
    echo "Lignes par table le jour de la sauvegarde ($(basename "$MANIFESTE")) :"
    sed 's/^/  /' "$MANIFESTE"
  else
    echo "Pas de manifeste a cote : le nombre de lignes n'est pas connu."
  fi
  ;;

table)
  SORTIE="${VERS:-$(dirname "$DUMP")/extrait-$TABLE-$(basename "$DUMP" .dump).sql}"
  pg_restore --data-only --table="$TABLE" --file="$SORTIE" "$DUMP"
  if [ ! -s "$SORTIE" ] || ! grep -q . "$SORTIE"; then
    echo "La table \"$TABLE\" n'est pas dans cette sauvegarde." >&2
    echo "Lance --lister pour voir ce qu'elle contient." >&2
    rm -f "$SORTIE"
    exit 1
  fi
  LIGNES="$(awk '/^COPY /{d=1;next} /^\\.$/{d=0} d' "$SORTIE" | wc -l)"
  echo "Ecrit : $SORTIE"
  echo "$LIGNES ligne(s) de donnees pour la table \"$TABLE\"."
  echo
  echo "Pour n'en remettre qu'une : ouvre le fichier, trouve la ligne"
  echo "dans le bloc COPY, et rejoue-la avec un INSERT. Rejouer tout le"
  echo "fichier tel quel ajoutera les lignes deja presentes."
  ;;

tout)
  [ -n "$VERS_BASE" ] || {
    echo "--tout exige --vers-base \"postgresql://...\"" >&2
    echo "Restaure dans une base neuve, pas dans la production." >&2
    exit 2
  }
  # Un garde-fou simple : refuser une cible qui ressemble a la base
  # servie par l'application en ce moment.
  if [ -r /etc/orderly/sauvegarde.env ]; then
    REF_PROD="$(sed -n 's/^SUPABASE_REF=//p' /etc/orderly/sauvegarde.env | tr -d '\r')"
    if [ -n "$REF_PROD" ] && printf '%s' "$VERS_BASE" | grep -qF -- "$REF_PROD"; then
      echo "Cette cible est la base de production ($REF_PROD)." >&2
      echo "Restaurer par dessus ecraserait les donnees actuelles." >&2
      echo "Cree une base neuve, restaure dedans, verifie, puis bascule" >&2
      echo "les variables d'environnement de l'application." >&2
      exit 3
    fi
  fi

  echo "Sauvegarde : $DUMP"
  echo "Cible      : $(printf '%s' "$VERS_BASE" | sed -E 's#://[^@]*@#://***@#')"
  echo
  echo "Les objets de meme nom deja presents dans la cible seront remplaces."
  printf 'Tape RESTAURER pour continuer : '
  read -r reponse
  [ "$reponse" = "RESTAURER" ] || { echo "Annule."; exit 0; }

  # --no-owner : les schemas auth et storage appartiennent a des roles
  # internes Supabase qui n'existent pas forcement dans la cible.
  pg_restore --clean --if-exists --no-owner --no-privileges \
             --exit-on-error --dbname="$VERS_BASE" "$DUMP"
  echo "Restauration terminee."
  ;;
esac

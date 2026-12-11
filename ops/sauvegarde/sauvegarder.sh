#!/usr/bin/env bash
#
# Sauvegarde la base Supabase d'Orderly sur ce serveur.
#
# Le projet Supabase n'a ni PITR ni sauvegarde : une ligne supprimee ne
# revient pas. Ce script est le seul filet. Il produit, par jour :
#
#   donnees-AAAA-MM-JJ.dump    le schema public : commandes, produits,
#                              evenements. C'est lui qui compte.
#   comptes-AAAA-MM-JJ.dump    les schemas auth et storage : comptes
#                              agents, fiches des fichiers.
#   fichiers-AAAA-MM-JJ.tar.gz les images produits du bucket.
#   manifeste-AAAA-MM-JJ.txt   le nombre de lignes par table, pour voir
#                              d'un coup d'oeil si une sauvegarde est
#                              anormale.
#
# Seul le premier est obligatoire : si les autres echouent, le script
# le signale mais garde la sauvegarde des donnees.

set -Eeuo pipefail

CONFIG="${ORDERLY_SAUVEGARDE_CONFIG:-/etc/orderly/sauvegarde.env}"
if [ ! -r "$CONFIG" ]; then
  echo "Configuration introuvable ou illisible : $CONFIG" >&2
  echo "Copie ops/sauvegarde/exemple.env vers ce chemin et remplis-le." >&2
  exit 2
fi
set -a
# shellcheck disable=SC1090
. "$CONFIG"
set +a

: "${SUPABASE_REF:?SUPABASE_REF manquant dans $CONFIG}"
: "${SUPABASE_DB_PASSWORD:?SUPABASE_DB_PASSWORD manquant dans $CONFIG}"
: "${SUPABASE_REGION:=eu-west-1}"
: "${DESTINATION:=/var/sauvegardes/orderly}"
: "${GARDER_JOURS:=30}"
: "${BUCKET:=product-images}"
: "${ALERTE_WEBHOOK:=}"
: "${DRIVE_DESTINATION:=}"
: "${DRIVE_GARDER_JOURS:=365}"
: "${RCLONE_CONFIG:=/etc/orderly/rclone.conf}"
# rclone lit sa configuration dans cette variable. On la fixe nous-memes :
# sous systemd, sans User=, HOME n'est pas defini et rclone chercherait
# sa configuration au mauvais endroit.
export RCLONE_CONFIG

# Le pooler, en mode session (port 5432). Le port 6543 est en mode
# transaction : pg_dump n'y fonctionne pas de facon fiable, il lui faut
# une seule connexion tenue du debut a la fin.
HOTE="${SUPABASE_POOLER:-aws-1-${SUPABASE_REGION}.pooler.supabase.com}"
PORT=5432
UTILISATEUR="postgres.${SUPABASE_REF}"
BASE=postgres

JOUR="$(date +%F)"
DEBUT="$(date +%s)"
JOURNAL="$DESTINATION/journal.txt"
PROBLEMES=()

mkdir -p "$DESTINATION"
chmod 700 "$DESTINATION"

dire() {
  printf '%s  %s\n' "$(date '+%F %T')" "$*" | tee -a "$JOURNAL"
}

# L'alerte ne doit jamais etre la cause de l'echec : tout y est
# rattrape et la fonction rend toujours 0.
#
# Le JSON est construit a la main, sans dependance. Plutot que de
# chercher a echapper les caracteres genants, on filtre a l'envers :
# on ne garde que lettres, chiffres, espaces et une poignee de
# ponctuations. Les deux seuls caracteres qui casseraient le JSON,
# le guillemet et l'antislash, ne peuvent donc pas passer.
alerter() {
  local texte="$1" propre
  [ -n "$ALERTE_WEBHOOK" ] || return 0
  propre="$(printf '%s' "$texte" | tr -cd "[:alnum:][:space:].,:;!?()/'-" | tr -s '[:space:]' ' ')"
  [ -n "$propre" ] || propre="sauvegarde Orderly en echec"
  curl -s -m 15 -X POST -H 'Content-Type: application/json' \
    --data-binary "{\"texte\": \"$propre\"}" "$ALERTE_WEBHOOK" >/dev/null 2>&1 || true
  return 0
}

# Le mot de passe passe par un fichier, pas par une variable
# d'environnement : l'environnement d'un processus est lisible par
# d'autres comptes du serveur, un fichier en 600 non.
PGPASSFILE="$(mktemp)"
chmod 600 "$PGPASSFILE"
printf '%s:%s:%s:%s:%s\n' "$HOTE" "$PORT" "$BASE" "$UTILISATEUR" "$SUPABASE_DB_PASSWORD" > "$PGPASSFILE"
export PGPASSFILE
# Le pooler Supabase presente une chaine signee par leur propre
# autorite : sans son certificat racine, on ne peut que chiffrer
# (require), pas authentifier le serveur. Si on fournit l'AC
# (Project Settings -> Database -> SSL Configuration), on passe en
# verify-full, qui ferme la porte a un interception.
#
# Supabase auto-heberge sur ce meme serveur : le pooler ecoute sur
# 127.0.0.1, sans TLS, et le trafic ne quitte pas la machine.
if [ "$HOTE" = 127.0.0.1 ] || [ "$HOTE" = localhost ]; then
  export PGSSLMODE=disable
elif [ -n "${SUPABASE_CA_CERT:-}" ] && [ -r "${SUPABASE_CA_CERT:-}" ]; then
  export PGSSLMODE=verify-full
  export PGSSLROOTCERT="$SUPABASE_CA_CERT"
else
  export PGSSLMODE=require
fi
export PGCONNECT_TIMEOUT=20

nettoyer() { rm -f "$PGPASSFILE"; }
trap nettoyer EXIT

echouer() {
  # On desarme le piege avant tout : sinon une commande qui echoue
  # a l'interieur d'echouer rappellerait echouer, en boucle.
  trap - ERR
  dire "ECHEC : $*"
  alerter "Sauvegarde Orderly du $JOUR en echec : $*"
  exit 1
}
trap 'echouer "interrompue ligne $LINENO"' ERR

# Le journal est garde court : il sert a lire les derniers jours,
# pas a archiver. systemd garde l'historique complet de son cote.
if [ -f "$JOURNAL" ] && [ "$(wc -l < "$JOURNAL")" -gt 5000 ]; then
  tail -n 2000 "$JOURNAL" > "$JOURNAL.court" && mv "$JOURNAL.court" "$JOURNAL"
fi

dire "--- Sauvegarde du $JOUR vers $DESTINATION"

vider() { pg_dump -w -h "$HOTE" -p "$PORT" -U "$UTILISATEUR" -d "$BASE" "$@"; }

# 1. Les donnees de l'application. Obligatoire.
#
# Le dump s'ecrit sous un nom provisoire et n'est promu qu'une fois
# verifie : ainsi un fichier portant le nom du jour est toujours un
# fichier relu avec succes, jamais un tronque qui rassure a tort.
CIBLE="$DESTINATION/donnees-$JOUR.dump"
dire "donnees (schema public)..."
vider --format=custom --compress=9 --quote-all-identifiers \
      --schema=public --file="$CIBLE.partiel" \
  || echouer "pg_dump du schema public"

# Un fichier present ne veut pas dire un fichier restaurable : on
# demande a pg_restore de lire son sommaire.
TAILLE="$(stat -c %s "$CIBLE.partiel")"
OBJETS="$(pg_restore --list "$CIBLE.partiel" 2>/dev/null | grep -c '^[0-9]' || true)"
if [ "$TAILLE" -lt 2000 ] || [ "${OBJETS:-0}" -lt 10 ]; then
  mv "$CIBLE.partiel" "$CIBLE.suspect"
  echouer "sauvegarde suspecte, ecartee en donnees-$JOUR.dump.suspect : $TAILLE octets, $OBJETS objets"
fi
mv "$CIBLE.partiel" "$CIBLE"
chmod 600 "$CIBLE"
dire "donnees : $(numfmt --to=iec "$TAILLE" 2>/dev/null || echo "$TAILLE o"), $OBJETS objets, relue sans erreur"

# 2. Comptes agents et fiches des fichiers. Utile, non bloquant :
# ces schemas appartiennent a des roles Supabase internes et l'acces
# peut changer de leur cote.
dire "comptes (schemas auth et storage)..."
if vider --format=custom --compress=9 --quote-all-identifiers \
         --schema=auth --schema=storage \
         --file="$DESTINATION/comptes-$JOUR.dump.partiel" 2>>"$JOURNAL"; then
  mv "$DESTINATION/comptes-$JOUR.dump.partiel" "$DESTINATION/comptes-$JOUR.dump"
  chmod 600 "$DESTINATION/comptes-$JOUR.dump"
  dire "comptes : $(numfmt --to=iec "$(stat -c %s "$DESTINATION/comptes-$JOUR.dump")" 2>/dev/null)"
else
  rm -f "$DESTINATION/comptes-$JOUR.dump.partiel"
  PROBLEMES+=("les schemas auth et storage n'ont pas pu etre sauvegardes")
  dire "comptes : echec (voir ci-dessus), on continue"
fi

# 3. Le manifeste : combien de lignes dans chaque table. C'est ce qui
# permet de reperer une sauvegarde faite pendant un incident.
dire "manifeste..."
if psql -w -h "$HOTE" -p "$PORT" -U "$UTILISATEUR" -d "$BASE" \
     --no-psqlrc --quiet --tuples-only --no-align --field-separator=' ' \
     -f "$(dirname "$0")/manifeste.sql" > "$DESTINATION/manifeste-$JOUR.txt" 2>>"$JOURNAL"; then
  dire "manifeste : $(wc -l < "$DESTINATION/manifeste-$JOUR.txt") tables"
else
  PROBLEMES+=("le manifeste n'a pas pu etre etabli")
  dire "manifeste : echec, on continue"
fi

# 4. Les images produits. Elles ne sont pas dans Postgres.
if [ -n "${SUPABASE_URL:-}" ] && [ -n "${SUPABASE_SECRET_KEY:-}" ]; then
  dire "images du bucket $BUCKET..."
  if python3 "$(dirname "$0")/fichiers.py" \
       --url "$SUPABASE_URL" --cle "$SUPABASE_SECRET_KEY" \
       --bucket "$BUCKET" \
       --vers "$DESTINATION/fichiers-$JOUR.tar.gz" 2>&1 | tee -a "$JOURNAL"; then
    chmod 600 "$DESTINATION/fichiers-$JOUR.tar.gz"
  else
    PROBLEMES+=("les images produits n'ont pas pu etre recuperees")
  fi
else
  dire "images : ignorees (SUPABASE_URL ou SUPABASE_SECRET_KEY non renseignes)"
fi

# 5. Menage. On garde GARDER_JOURS sauvegardes quotidiens, et pour
# toujours celles du 1er de chaque mois.
dire "menage (on garde $GARDER_JOURS jours, et tous les 1ers du mois)..."
SUPPRIMEES=0
# On decide sur la date portee par le nom du fichier, pas sur sa date de
# modification : une copie ou un rsync change la seconde, jamais la
# premiere. Et les sauvegardes mensuelles, gardees a part, ne doivent pas
# consommer la fenetre des GARDER_JOURS jours.
LIMITE="$(date -d "-$GARDER_JOURS days" +%F)"
for vieux in "$DESTINATION"/{donnees,comptes,manifeste,fichiers}-*; do
  [ -e "$vieux" ] || continue
  jour="$(basename "$vieux" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}')" || continue
  case "$jour" in
    *-01) continue ;;  # 1er du mois : garde indefiniment
  esac
  if [[ "$jour" < "$LIMITE" ]]; then
    rm -f "$vieux"
    SUPPRIMEES=$((SUPPRIMEES + 1))
  fi
done
dire "menage : $SUPPRIMEES fichier(s) supprime(s), plus ancienne gardee : $(basename "$(ls -1 "$DESTINATION"/donnees-* 2>/dev/null | sort | head -1)" 2>/dev/null || echo aucune)"

# 6. Copie hors du VPS, sur Google Drive. Si le VPS disparait, les
# sauvegardes locales disparaissent avec lui : c'est cette copie qui
# reste. Non bloquant : la sauvegarde locale est deja faite et relue.
#
# "rclone copy" n'efface jamais rien sur Drive et n'envoie que ce qui
# manque : apres une panne de Drive, la nuit suivante rattrape les jours
# manques. Les fichiers .partiel et .suspect ne sont jamais envoyes.
if [ -n "$DRIVE_DESTINATION" ]; then
  dire "copie vers Google Drive ($DRIVE_DESTINATION)..."
  RCLONE_OPTIONS=(--retries 3 --contimeout 30s --timeout 5m --log-level ERROR)
  if ! command -v rclone >/dev/null; then
    PROBLEMES+=("rclone n'est pas installe, aucune copie sur Google Drive")
    dire "drive : rclone introuvable (relancer installer.sh)"
  elif [ ! -r "$RCLONE_CONFIG" ]; then
    PROBLEMES+=("rclone n'est pas configure ($RCLONE_CONFIG), aucune copie sur Google Drive")
    dire "drive : configuration rclone absente : $RCLONE_CONFIG"
  elif rclone copy "$DESTINATION" "$DRIVE_DESTINATION" "${RCLONE_OPTIONS[@]}" \
         --filter "+ /donnees-*.dump" --filter "+ /comptes-*.dump" \
         --filter "+ /fichiers-*.tar.gz" --filter "+ /manifeste-*.txt" \
         --filter "- *" 2>>"$JOURNAL"; then
    # On verifie que la sauvegarde du jour est bien arrivee, plutot que
    # de croire rclone sur parole. La liste est lue en entier avant le
    # grep : un "grep -q" en bout de tube couperait rclone en route, et
    # avec pipefail une copie reussie passerait pour un echec.
    SUR_DRIVE="$(rclone lsf "$DRIVE_DESTINATION" --files-only "${RCLONE_OPTIONS[@]}" 2>>"$JOURNAL" || true)"
    if grep -qx "donnees-$JOUR.dump" <<<"$SUR_DRIVE"; then
      dire "drive : copie faite et verifiee"
    else
      PROBLEMES+=("la copie sur Google Drive n'a pas pu etre verifiee")
      dire "drive : donnees-$JOUR.dump absent de Drive apres la copie"
    fi
    # Menage sur Drive : on garde DRIVE_GARDER_JOURS jours, et pour
    # toujours les 1ers du mois. 0 = on ne supprime jamais rien.
    if [ "$DRIVE_GARDER_JOURS" -gt 0 ] 2>/dev/null; then
      rclone delete "$DRIVE_DESTINATION" --min-age "${DRIVE_GARDER_JOURS}d" "${RCLONE_OPTIONS[@]}" \
        --filter "- *-01.*" \
        --filter "+ /donnees-*.dump" --filter "+ /comptes-*.dump" \
        --filter "+ /fichiers-*.tar.gz" --filter "+ /manifeste-*.txt" \
        --filter "- *" 2>>"$JOURNAL" \
        || dire "drive : le menage a echoue, sans gravite (voir ci-dessus)"
    fi
  else
    PROBLEMES+=("la copie vers Google Drive a echoue")
    dire "drive : echec de l'envoi (voir ci-dessus)"
  fi
else
  dire "drive : ignore (DRIVE_DESTINATION non renseigne) - les sauvegardes ne sont QUE sur ce VPS"
fi

DUREE=$(( $(date +%s) - DEBUT ))
TOTAL="$(du -sh "$DESTINATION" | cut -f1)"

if [ ${#PROBLEMES[@]} -gt 0 ]; then
  dire "TERMINEE AVEC RESERVES en ${DUREE}s, $TOTAL au total"
  for p in "${PROBLEMES[@]}"; do dire "  reserve : $p"; done
  alerter "Sauvegarde Orderly du $JOUR : les donnees sont sauvees, mais $(IFS='; '; echo "${PROBLEMES[*]}")."
else
  dire "TERMINEE en ${DUREE}s, $TOTAL au total"
fi

# Un repere lisible d'un coup d'oeil, pour savoir quand ca a tourne.
# Le "|| true" de la fin compte : un bloc qui se termine sur un &&
# faux rend 1, set -e declencherait le piege ERR, et chaque
# sauvegarde REUSSIE s'annoncerait en echec.
{
  echo "derniere sauvegarde reussie : $(date '+%F %T %Z')"
  echo "duree : ${DUREE}s"
  echo "place occupee : $TOTAL"
  if [ ${#PROBLEMES[@]} -gt 0 ]; then
    printf 'reserve : %s\n' "${PROBLEMES[@]}"
  fi
} > "$DESTINATION/etat.txt" || true

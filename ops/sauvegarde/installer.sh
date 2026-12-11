#!/usr/bin/env bash
#
# Installe la sauvegarde Orderly sur ce serveur. A lancer en root,
# depuis le dossier ops/sauvegarde du depot :
#
#   sudo ./installer.sh
#
# Peut etre relance sans risque : il ne refait que ce qui manque et
# n'ecrase jamais la configuration deja remplie.

set -Eeuo pipefail

[ "$(id -u)" = 0 ] || { echo "A lancer avec sudo." >&2; exit 1; }

SOURCE="$(cd "$(dirname "$0")" && pwd)"
CIBLE=/opt/orderly-sauvegarde
CONFIG=/etc/orderly/sauvegarde.env
DONNEES=/var/sauvegardes/orderly

echo "== 0. Outils de base"
# python3 sert a recuperer les images du bucket, curl a envoyer
# l'alerte. Hors de la branche pg_dump : ils manqueraient si le
# client PostgreSQL 17 etait deja installe.
if command -v apt-get >/dev/null; then
  apt-get update -qq
  apt-get install -y -qq curl ca-certificates python3 coreutils >/dev/null
fi
echo "   curl $(command -v curl >/dev/null && echo ok || echo MANQUANT), python3 $(command -v python3 >/dev/null && echo ok || echo MANQUANT)"

echo "== 1. pg_dump version 17"
# La base Supabase est en PostgreSQL 17.12. pg_dump refuse de lire un
# serveur plus recent que lui : les paquets par defaut d'Ubuntu et
# Debian s'arretent souvent a la 16, d'ou le depot officiel PostgreSQL.
# Le "|| true" compte : sans lui, pg_dump absent ferait sortir le
# script avant la branche qui l installe.
MAJEUR="$(pg_dump --version 2>/dev/null | grep -oE "[0-9]+" | head -1 || true)"
if [ -n "$MAJEUR" ] && [ "$MAJEUR" -ge 17 ]; then
  echo "   deja present : $(pg_dump --version)"
else
  if ! command -v apt-get >/dev/null; then
    echo "   Ce serveur n'est pas sous Debian/Ubuntu." >&2
    echo "   Installe le paquet client PostgreSQL 17 a la main, puis relance." >&2
    exit 1
  fi
  apt-get update -qq
  apt-get install -y -qq gnupg lsb-release >/dev/null
  install -d -m 0755 /usr/share/postgresql-common/pgdg
  curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
    -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
    > /etc/apt/sources.list.d/pgdg.list
  apt-get update -qq
  apt-get install -y -qq postgresql-client-17 >/dev/null
  echo "   installe : $(pg_dump --version)"
fi

echo "== 1b. rclone (copie sur Google Drive)"
# Le paquet .deb officiel plutot que celui d'apt : les versions des
# depots Ubuntu/Debian ont souvent plusieurs annees de retard.
if command -v rclone >/dev/null; then
  echo "   deja present : $(rclone version | head -1)"
elif command -v dpkg >/dev/null; then
  ARCH="$(dpkg --print-architecture)"
  DEB="$(mktemp --suffix=.deb)"
  # Non bloquant : sans rclone, la sauvegarde locale marche quand meme.
  if curl -fsSL "https://downloads.rclone.org/rclone-current-linux-${ARCH}.deb" -o "$DEB" \
     && dpkg -i "$DEB" >/dev/null; then
    echo "   installe : $(rclone version | head -1)"
  else
    echo "   ECHEC de l'installation de rclone : pas de copie sur Drive tant qu'il manque." >&2
  fi
  rm -f "$DEB"
else
  echo "   Installe rclone a la main (https://rclone.org/install/), puis relance." >&2
fi

echo "== 2. Scripts dans $CIBLE"
install -d -m 0755 "$CIBLE"
install -m 0755 "$SOURCE/sauvegarder.sh" "$CIBLE/"
install -m 0755 "$SOURCE/restaurer.sh"   "$CIBLE/"
install -m 0644 "$SOURCE/manifeste.sql"  "$CIBLE/"
install -m 0644 "$SOURCE/fichiers.py"    "$CIBLE/"
install -m 0644 "$SOURCE/LISEZMOI.md"    "$CIBLE/" 2>/dev/null || true
echo "   copies"

echo "== 3. Dossier des sauvegardes $DONNEES"
install -d -m 0700 "$DONNEES"
echo "   pret"

echo "== 4. Configuration $CONFIG"
install -d -m 0755 /etc/orderly
if [ -e "$CONFIG" ]; then
  echo "   deja presente, laissee telle quelle"
else
  install -m 0600 "$SOURCE/exemple.env" "$CONFIG"
  echo "   modele depose. REMPLIS-LE AVANT LA SUITE :"
  echo "     sudo nano $CONFIG"
fi

echo "== 5. Minuterie systemd"
install -m 0644 "$SOURCE/orderly-sauvegarde.service" /etc/systemd/system/
install -m 0644 "$SOURCE/orderly-sauvegarde.timer"   /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now orderly-sauvegarde.timer
echo "   minuterie activee"

if ! grep -qE "^SUPABASE_REF=.+" "$CONFIG"; then
  echo
  echo "   ATTENTION : SUPABASE_REF est encore vide dans $CONFIG."
  echo "   Tant qu il l est, la sauvegarde de 3h30 echouera."
fi

cat <<MESSAGE

== Installe.

Il reste deux choses a faire, dans cet ordre :

  1. Remplir la configuration :
       sudo nano $CONFIG

  2. Lancer une premiere sauvegarde a la main pour verifier :
       sudo $CIBLE/sauvegarder.sh

     Puis regarder ce qu'elle a produit :
       sudo ls -lh $DONNEES
       sudo cat $DONNEES/etat.txt

Ensuite elle tourne seule chaque nuit a 3h30.

  Copie sur Google Drive : si ce n'est pas deja fait, connecter
  rclone a Google Drive (voir LISEZMOI.md, "Copie sur Google Drive") :
       sudo rclone config --config /etc/orderly/rclone.conf

  Prochaine execution prevue :  systemctl list-timers orderly-sauvegarde
  Journal des dernieres fois :  journalctl -u orderly-sauvegarde -n 50
MESSAGE

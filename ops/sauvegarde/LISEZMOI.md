# Sauvegarde de la base Orderly

Le projet Supabase d'Orderly n'a **ni PITR ni sauvegarde automatique** :
une ligne supprimée ne revient pas. Ces scripts posent le filet
manquant, sur un serveur qui n'est pas celui de Supabase.

Tout tourne depuis le VPS. L'application n'est pas touchée : elle ne
sait même pas que la sauvegarde existe.

## Ce qui est sauvegardé, chaque nuit à 3h30

| Fichier | Contenu | Obligatoire |
|---|---|---|
| `donnees-AAAA-MM-JJ.dump` | schéma `public` : commandes, produits, événements, dépenses | oui |
| `comptes-AAAA-MM-JJ.dump` | schémas `auth` et `storage` : comptes agents, fiches des fichiers | non |
| `fichiers-AAAA-MM-JJ.tar.gz` | les images produits du bucket | non |
| `manifeste-AAAA-MM-JJ.txt` | nombre de lignes par table ce jour-là | non |

Si une partie non obligatoire échoue, la sauvegarde des données est
quand même conservée et le script le signale.

La base fait 26 Mo : un dump compressé pèse quelques mégaoctets et
prend quelques secondes.

**Conservation** : les 30 dernières sauvegardes quotidiennes, plus
celles du 1<sup>er</sup> de chaque mois, gardées indéfiniment.

## Installation

Sur le VPS, une seule fois :

```bash
git clone <ton-depot> orderly && cd orderly/ops/sauvegarde
sudo ./installer.sh
sudo nano /etc/orderly/sauvegarde.env     # remplir
sudo /opt/orderly-sauvegarde/sauvegarder.sh   # premier essai
```

L'installeur met en place le client PostgreSQL 17 (la base Supabase est
en 17.12, et `pg_dump` refuse de lire un serveur plus récent que lui),
copie les scripts dans `/opt/orderly-sauvegarde`, crée
`/var/sauvegardes/orderly` en 700, et active la minuterie systemd.

### Ce qu'il faut mettre dans la configuration

Les valeurs se trouvent dans le `.env.local` de l'application :

| Variable | Où la trouver |
|---|---|
| `SUPABASE_REF` | la première partie de `NEXT_PUBLIC_SUPABASE_URL` |
| `SUPABASE_DB_PASSWORD` | la ligne `Database password:` de `.env.local` |
| `SUPABASE_URL` | `NEXT_PUBLIC_SUPABASE_URL` en entier |
| `SUPABASE_SECRET_KEY` | `SUPABASE_SECRET_KEY` |
| `SUPABASE_CA_CERT` | optionnel : Project Settings → Database → SSL Configuration |

Le pooler Supabase présente un certificat signé par leur propre
autorité. Sans `SUPABASE_CA_CERT`, la connexion est **chiffrée mais le
serveur n'est pas authentifié** (`sslmode=require`). En déposant leur
certificat racine sur le VPS et en renseignant son chemin, la
sauvegarde passe en `verify-full`.

Le fichier est en `chmod 600` et appartient à root : il contient le mot
de passe de la base. Il n'est **pas** versionné — seul `exemple.env`
l'est.

## Copie sur Google Drive

Après chaque sauvegarde, les fichiers sont copiés dans Google Drive avec
`rclone`. C'est la copie qui reste si le VPS tombe. Elle n'efface jamais
rien d'elle-même sur Drive : seul le ménage de `DRIVE_GARDER_JOURS` (365
jours par défaut, les 1<sup>ers</sup> du mois gardés pour toujours)
retire les plus anciennes. Si Drive est injoignable une nuit, la nuit
suivante rattrape ce qui manque.

### Connecter Google Drive (une seule fois)

Le VPS n'a pas de navigateur : l'autorisation Google se fait sur ton
PC, puis on colle le résultat sur le VPS.

1. **Sur ton PC Windows**, installe rclone (PowerShell) :
   ```powershell
   winget install Rclone.Rclone
   ```
2. **Sur le VPS** :
   ```bash
   sudo rclone config --config /etc/orderly/rclone.conf
   ```
   Réponds :
   - `n` (nouveau remote), nom : **`gdrive`**
   - type de stockage : **`drive`** (Google Drive)
   - `client_id` et `client_secret` : laisser vide (Entrée)
   - scope : **`drive.file`** — rclone ne verra que les fichiers qu'il a
     lui-même créés, pas le reste de ton Drive
   - `service_account_file` : vide ; configuration avancée : `n`
   - « Use web browser to automatically authenticate? » : **`n`**
3. rclone affiche une commande du genre `rclone authorize "drive" "..."`.
   **Copie-la et lance-la sur ton PC** : le navigateur s'ouvre, tu te
   connectes au compte Google qui a les 5 To et tu acceptes.
4. Le PC affiche un long code (`{"access_token": ...}` ou une chaîne
   `eyJ...`). **Colle-le dans le VPS**, puis `n` (pas de Shared Drive),
   `y` pour valider, `q` pour quitter.
5. Protège le fichier, il donne accès à ton Drive :
   ```bash
   sudo chmod 600 /etc/orderly/rclone.conf
   ```
6. Dans `/etc/orderly/sauvegarde.env`, ajoute :
   ```bash
   DRIVE_DESTINATION="gdrive:Sauvegardes Orderly"
   DRIVE_GARDER_JOURS=365
   ```
7. Essaie :
   ```bash
   sudo /opt/orderly-sauvegarde/sauvegarder.sh
   sudo RCLONE_CONFIG=/etc/orderly/rclone.conf rclone lsl "gdrive:Sauvegardes Orderly"
   ```
   Le dossier **Sauvegardes Orderly** apparaît aussi dans ton Drive.

**À savoir** : ces fichiers contiennent toute la base, y compris les
téléphones des clients et les comptes des agents. Le compte Google qui
les reçoit doit avoir la **validation en deux étapes** activée.

### Restaurer depuis Drive (si le VPS est perdu)

Télécharge le `donnees-AAAA-MM-JJ.dump` voulu depuis Drive (ou
`rclone copy` vers un nouveau serveur), puis utilise `restaurer.sh`
comme décrit plus bas.

## Surveiller

```bash
systemctl list-timers orderly-sauvegarde    # prochaine exécution
cat /var/sauvegardes/orderly/etat.txt       # la dernière réussie
journalctl -u orderly-sauvegarde -n 50      # le détail
```

Pour être averti d'un échec, renseigner `ALERTE_WEBHOOK` dans la
configuration : le script y envoie un `POST` JSON `{"texte": "..."}`
quand quelque chose a lâché.

## Récupérer quelque chose

### Une commande supprimée par erreur

C'est le cas courant. On n'écrase rien :

```bash
cd /opt/orderly-sauvegarde
./restaurer.sh --lister /var/sauvegardes/orderly/donnees-2026-12-03.dump
./restaurer.sh --table leads /var/sauvegardes/orderly/donnees-2026-12-03.dump
```

Le second écrit un fichier `.sql` à côté de la sauvegarde. On l'ouvre,
on trouve la ligne dans le bloc `COPY`, et on la remet par un `INSERT`.

Rejouer le fichier entier rajouterait toutes les lignes, y compris
celles déjà présentes : il faut découper.

Le `manifeste-*.txt` sert à choisir **quelle** sauvegarde ouvrir : si
`leads` est passé de 2299 à 12, c'est celle de la veille qu'il faut.

### Tout, après un désastre

```bash
./restaurer.sh --tout /var/sauvegardes/orderly/donnees-2026-12-03.dump \
  --vers-base "postgresql://postgres:...@localhost:5432/essai"
```

On restaure dans une base **neuve**, on vérifie, puis on bascule les
variables d'environnement de l'application. Le script refuse une cible
qui est la base de production : restaurer par-dessus écraserait l'état
actuel, qui est peut-être encore partiellement bon.

Les images se remettent en dépaquetant l'archive et en les renvoyant
dans le bucket — elles gardent leurs noms, donc les URL enregistrées en
base retombent dessus.

## Ce que cette sauvegarde ne fait pas

- Elle tourne une fois par jour. Ce qui est créé puis supprimé dans la
  même journée est perdu. Pour faire mieux il faut du PITR, donc un
  Supabase payant ou une base auto-hébergée.
- Elle ne sauvegarde pas les *migrations* : elles sont dans le dépôt
  git, c'est leur place.
- Elle n'est pas testée toute seule. Une fois par trimestre, lancer un
  `--lister` et un `--table` pour vérifier qu'on sait encore s'en
  servir.
- Sans `DRIVE_DESTINATION`, elle ne vit que sur le VPS : si le VPS
  brûle, les sauvegardes avec. Voir « Copie sur Google Drive ».

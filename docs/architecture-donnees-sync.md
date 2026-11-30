# Architecture des données et stratégie de synchronisation (SQLite ↔ MySQL)

Ce document précise l'implémentation technique des règles **RM-01, RM-03, RM-06, RM-10, RM-15, RM-17, RM-18 et RM-19**.

---

## 1. Principes fondamentaux
1. **Offline-first sur mobile (SQLite) :** toute lecture et écriture courante s'exécute d'abord sur SQLite.
2. **UUID générés côté client :** toutes les entités synchronisables utilisent un UUID v4 (`TEXT` en SQLite, `CHAR(36)` en MySQL) créé sur le téléphone dès la création, supprimant tout risque de collision d'identifiants lors d'une création hors connexion.
3. **Suppression logique (`date_suppression`) :** les suppressions d'entités synchronisables renseignent `date_suppression` (horodatage UTC ISO-8601) afin de pouvoir propager les suppressions lors de la synchronisation.

---

## 2. États de synchronisation locaux (SQLite)
Chaque enregistrement synchronisable porte une colonne locale `etat_sync` :
- `en_attente_creation` : créé hors ligne, pas encore envoyé au serveur.
- `en_attente_maj` : modifié ou supprimé logiquement localement après une synchro précédente.
- `synchronise` : identique au dernier état connu du serveur.
- `conflit` : divergence détectée lors d'un push, en attente d'arbitrage explicite ou automatique tracé.

La table locale `synchronisation` joue le rôle de **journal d'outbox** ordonné chronologiquement pour garantir la rejouabilité et l'ordre référentiel (ex. : `objectif` avant `programme` avant `etape` avant `tache`).

---

## 3. Protocole de synchronisation (Phase 2)
1. **Push (Mobile → FastAPI) :**
   - Le client envoie un lot d'opérations `en_attente` depuis `synchronisation` (avec `id_operation` pour garantir l'idempotence côté MySQL).
   - Le serveur vérifie la propriété (`id_utilisateur` du jeton JWT == propriétaire de la ressource, `RM-01` / `RM-19`).
2. **Détection et résolution des conflits (`RM-18`) :**
   - Le client transmet l'horodatage de base connu ou la date de modification locale (`date_modification`).
   - **Stratégie par type d'entité :**
     - *Préférences / Objectifs / Tâches* : dernier horodatage valide (`date_modification`) avec journalisation dans `synchronisation` si écrasement d'une modification concurrente, ou marquage `conflit` si l'écart porte sur une transition terminale (`terminee` / `remplacee`).
     - *Bilans quotidiens (`BILAN` / `EVALUATION_BILAN`)* : unicité sur `(id_utilisateur, date_bilan)`. Si un bilan `valide` existe déjà des deux côtés, le serveur refuse l'écrasement silencieux et renvoie un conflit exploitable côté mobile.
     - *Programmes (`PROGRAMME`)* : unicité d'un seul programme `actif` par objectif (`uq_programme_actif_objectif`). En cas d'activation concurrente, l'ancien programme actif est archivé ou un conflit explicite est remonté.
3. **Pull (FastAPI → Mobile) :**
   - Le client demande les modifications serveur depuis `sync_metadata['last_pull_at']` et met à jour SQLite dans une transaction atomique.

---

## 4. Migration Espace local → Compte distant
Lorsqu'un utilisateur démarre en `mode_compte = 'local'` puis crée ou relie un compte distant :
1. Les données créées localement conservent leurs UUID.
2. En cas de création de compte, `id_utilisateur` local devient (ou est rattaché à) l'utilisateur distant et toutes ses entités passent en `en_attente_creation` vers MySQL.
3. En cas de connexion à un compte distant existant, les entités locales sont réaffectées à l'`id_utilisateur` distant dans une transaction SQLite avant le premier push.

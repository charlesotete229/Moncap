-- ============================================================================
-- Moncap - Schéma SQLite local (Phase 1+ : Offline-first)
-- Aligné sur le Cahier des Charges v1.1
-- ============================================================================

PRAGMA foreign_keys = ON;

-- Métadonnées locales de synchronisation (curseurs, identifiant d'appareil, etc.)
CREATE TABLE IF NOT EXISTS sync_metadata (
    cle TEXT PRIMARY KEY,
    valeur TEXT NOT NULL,
    date_modification TEXT NOT NULL
);

-- 1. UTILISATEUR
CREATE TABLE IF NOT EXISTS utilisateur (
    id_utilisateur TEXT PRIMARY KEY,
    nom TEXT NOT NULL DEFAULT '',
    prenom TEXT NOT NULL DEFAULT '',
    email TEXT UNIQUE,
    mot_de_passe_hash TEXT,
    mode_compte TEXT NOT NULL DEFAULT 'local' CHECK (mode_compte IN ('local', 'distant')),
    statut_compte TEXT NOT NULL DEFAULT 'actif' CHECK (statut_compte IN ('actif', 'suspendu', 'supprime')),
    date_creation TEXT NOT NULL,
    date_modification TEXT NOT NULL,
    date_suppression TEXT,
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit'))
);

-- 2. PREFERENCE
CREATE TABLE IF NOT EXISTS preference (
    id_preference TEXT PRIMARY KEY,
    id_utilisateur TEXT NOT NULL UNIQUE,
    theme TEXT NOT NULL DEFAULT 'auto' CHECK (theme IN ('clair', 'sombre', 'auto')),
    premier_jour_semaine TEXT NOT NULL DEFAULT 'lundi' CHECK (premier_jour_semaine IN ('lundi', 'dimanche')),
    format_heure TEXT NOT NULL DEFAULT '24h' CHECK (format_heure IN ('24h', '12h')),
    heure_bilan TEXT NOT NULL DEFAULT '20:00',
    delai_verrouillage INTEGER NOT NULL DEFAULT 60 CHECK (delai_verrouillage >= 0),
    ia_active INTEGER NOT NULL DEFAULT 1 CHECK (ia_active IN (0, 1)),
    notif_taches_actives INTEGER NOT NULL DEFAULT 1 CHECK (notif_taches_actives IN (0, 1)),
    notif_bilan_active INTEGER NOT NULL DEFAULT 1 CHECK (notif_bilan_active IN (0, 1)),
    notif_alertes_actives INTEGER NOT NULL DEFAULT 1 CHECK (notif_alertes_actives IN (0, 1)),
    masquer_contenu_notif INTEGER NOT NULL DEFAULT 0 CHECK (masquer_contenu_notif IN (0, 1)),
    date_modification TEXT NOT NULL,
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    FOREIGN KEY (id_utilisateur) REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
);

-- 3. DISPONIBILITE_HABITUELLE
CREATE TABLE IF NOT EXISTS disponibilite_habituelle (
    id_disponibilite TEXT PRIMARY KEY,
    id_utilisateur TEXT NOT NULL,
    jour_semaine INTEGER NOT NULL CHECK (jour_semaine BETWEEN 1 AND 7),
    heure_debut TEXT NOT NULL,
    heure_fin TEXT NOT NULL,
    actif INTEGER NOT NULL DEFAULT 1 CHECK (actif IN (0, 1)),
    date_modification TEXT NOT NULL,
    date_suppression TEXT,
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    CHECK (heure_fin > heure_debut),
    FOREIGN KEY (id_utilisateur) REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_dispo_utilisateur
    ON disponibilite_habituelle(id_utilisateur, jour_semaine)
    WHERE date_suppression IS NULL;

-- 4. OBJECTIF
CREATE TABLE IF NOT EXISTS objectif (
    id_objectif TEXT PRIMARY KEY,
    id_utilisateur TEXT NOT NULL,
    titre TEXT NOT NULL CHECK (length(trim(titre)) > 0),
    description TEXT NOT NULL DEFAULT '',
    categorie TEXT NOT NULL DEFAULT 'personnel',
    type_periode TEXT NOT NULL CHECK (type_periode IN ('quotidien', 'hebdomadaire', 'mensuel', 'annuel')),
    date_debut TEXT,
    date_echeance TEXT,
    priorite TEXT NOT NULL DEFAULT 'moyenne' CHECK (priorite IN ('basse', 'moyenne', 'haute', 'critique')),
    resultat_attendu TEXT NOT NULL DEFAULT '',
    mode_progression TEXT NOT NULL DEFAULT 'etapes' CHECK (mode_progression IN ('etapes', 'manuel', 'jalons')),
    progression_pourcent REAL NOT NULL DEFAULT 0 CHECK (progression_pourcent >= 0 AND progression_pourcent <= 100),
    statut TEXT NOT NULL DEFAULT 'actif' CHECK (statut IN ('actif', 'suspendu', 'termine', 'abandonne')),
    date_creation TEXT NOT NULL,
    date_modification TEXT NOT NULL,
    date_suppression TEXT,
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    CHECK (date_echeance IS NULL OR date_debut IS NULL OR date_echeance >= date_debut),
    FOREIGN KEY (id_utilisateur) REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_objectif_utilisateur_statut
    ON objectif(id_utilisateur, statut)
    WHERE date_suppression IS NULL;

-- 5. RECOMMANDATION_IA
CREATE TABLE IF NOT EXISTS recommandation_ia (
    id_recommandation TEXT PRIMARY KEY,
    id_utilisateur TEXT NOT NULL,
    id_objectif TEXT,
    type_recommandation TEXT NOT NULL,
    contenu TEXT NOT NULL,
    date_generation TEXT NOT NULL,
    statut_recommandation TEXT NOT NULL DEFAULT 'en_attente'
        CHECK (statut_recommandation IN ('en_attente', 'acceptee', 'refusee', 'ignoree')),
    contexte_analyse TEXT NOT NULL DEFAULT '{}',
    date_modification TEXT NOT NULL,
    date_suppression TEXT,
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    FOREIGN KEY (id_utilisateur) REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE,
    FOREIGN KEY (id_objectif) REFERENCES objectif(id_objectif) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_recommandation_utilisateur
    ON recommandation_ia(id_utilisateur, statut_recommandation)
    WHERE date_suppression IS NULL;

-- 6. CONVERSATION_IA
CREATE TABLE IF NOT EXISTS conversation_ia (
    id_conversation TEXT PRIMARY KEY,
    id_utilisateur TEXT NOT NULL,
    titre TEXT NOT NULL DEFAULT 'Nouvelle conversation',
    date_creation TEXT NOT NULL,
    date_modification TEXT NOT NULL,
    date_suppression TEXT,
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    FOREIGN KEY (id_utilisateur) REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
);

-- 7. MESSAGE_IA
CREATE TABLE IF NOT EXISTS message_ia (
    id_message TEXT PRIMARY KEY,
    id_conversation TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('utilisateur', 'assistant', 'systeme')),
    contenu TEXT NOT NULL,
    date_envoi TEXT NOT NULL,
    metadonnees TEXT NOT NULL DEFAULT '{}',
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    FOREIGN KEY (id_conversation) REFERENCES conversation_ia(id_conversation) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_message_conversation
    ON message_ia(id_conversation, date_envoi);

-- 8. PROGRAMME (RM-02, RM-03 : un seul programme actif par objectif)
CREATE TABLE IF NOT EXISTS programme (
    id_programme TEXT PRIMARY KEY,
    id_objectif TEXT NOT NULL,
    id_recommandation TEXT,
    id_conversation TEXT,
    numero_version INTEGER NOT NULL CHECK (numero_version >= 1),
    origine TEXT NOT NULL DEFAULT 'manuelle' CHECK (origine IN ('manuelle', 'generation_ia', 'reajustement_ia')),
    statut TEXT NOT NULL DEFAULT 'actif' CHECK (statut IN ('proposition', 'actif', 'archive', 'refuse')),
    date_creation TEXT NOT NULL,
    date_validation TEXT,
    valide_par_utilisateur INTEGER NOT NULL DEFAULT 0 CHECK (valide_par_utilisateur IN (0, 1)),
    date_modification TEXT NOT NULL,
    date_suppression TEXT,
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    UNIQUE (id_objectif, numero_version),
    FOREIGN KEY (id_objectif) REFERENCES objectif(id_objectif) ON DELETE CASCADE,
    FOREIGN KEY (id_recommandation) REFERENCES recommandation_ia(id_recommandation) ON DELETE SET NULL,
    FOREIGN KEY (id_conversation) REFERENCES conversation_ia(id_conversation) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_programme_actif_objectif
    ON programme(id_objectif)
    WHERE statut = 'actif' AND date_suppression IS NULL;

-- 9. ETAPE
CREATE TABLE IF NOT EXISTS etape (
    id_etape TEXT PRIMARY KEY,
    id_programme TEXT NOT NULL,
    titre TEXT NOT NULL CHECK (length(trim(titre)) > 0),
    description TEXT NOT NULL DEFAULT '',
    ordre INTEGER NOT NULL CHECK (ordre >= 1),
    date_debut_prevue TEXT,
    date_fin_prevue TEXT,
    statut TEXT NOT NULL DEFAULT 'a_faire' CHECK (statut IN ('a_faire', 'en_cours', 'terminee', 'abandonnee')),
    date_modification TEXT NOT NULL,
    date_suppression TEXT,
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    CHECK (date_fin_prevue IS NULL OR date_debut_prevue IS NULL OR date_fin_prevue >= date_debut_prevue),
    FOREIGN KEY (id_programme) REFERENCES programme(id_programme) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_etape_programme_ordre
    ON etape(id_programme, ordre)
    WHERE date_suppression IS NULL;

-- 10. TACHE (RM-06, RM-07, RM-10, RM-15)
CREATE TABLE IF NOT EXISTS tache (
    id_tache TEXT PRIMARY KEY,
    id_utilisateur TEXT NOT NULL,
    id_etape TEXT,
    id_objectif TEXT,
    id_tache_origine TEXT,
    titre TEXT NOT NULL CHECK (length(trim(titre)) > 0),
    description TEXT NOT NULL DEFAULT '',
    date_prevue TEXT,
    heure_debut TEXT,
    duree_estimee INTEGER CHECK (duree_estimee IS NULL OR duree_estimee > 0),
    priorite TEXT NOT NULL DEFAULT 'moyenne' CHECK (priorite IN ('basse', 'moyenne', 'haute', 'critique')),
    statut TEXT NOT NULL DEFAULT 'a_faire'
        CHECK (statut IN ('a_faire', 'en_cours', 'terminee', 'partiellement_realisee', 'non_realisee', 'remplacee')),
    origine TEXT NOT NULL DEFAULT 'manuelle' CHECK (origine IN ('manuelle', 'generation_ia', 'reajustement_ia')),
    nb_reports INTEGER NOT NULL DEFAULT 0 CHECK (nb_reports >= 0),
    date_creation TEXT NOT NULL,
    date_modification TEXT NOT NULL,
    date_suppression TEXT,
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    FOREIGN KEY (id_utilisateur) REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE,
    FOREIGN KEY (id_etape) REFERENCES etape(id_etape) ON DELETE SET NULL,
    FOREIGN KEY (id_objectif) REFERENCES objectif(id_objectif) ON DELETE SET NULL,
    FOREIGN KEY (id_tache_origine) REFERENCES tache(id_tache) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_tache_utilisateur_date_statut
    ON tache(id_utilisateur, date_prevue, statut)
    WHERE date_suppression IS NULL;

CREATE INDEX IF NOT EXISTS idx_tache_etape
    ON tache(id_etape)
    WHERE date_suppression IS NULL;

-- Triggers d'intégrité RM-06 : si id_etape est renseigné, id_objectif (si fourni) doit correspondre
-- à l'objectif du programme de l'étape (ou est automatiquement synchronisé à l'insertion/MAJ).
CREATE TRIGGER IF NOT EXISTS trg_tache_check_etape_objectif_ins
BEFORE INSERT ON tache
WHEN NEW.id_etape IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'RM-06: id_objectif incohérent avec id_etape')
    WHERE NEW.id_objectif IS NOT NULL
      AND NEW.id_objectif != (
          SELECT p.id_objectif
          FROM etape e
          JOIN programme p ON p.id_programme = e.id_programme
          WHERE e.id_etape = NEW.id_etape
      );
END;

CREATE TRIGGER IF NOT EXISTS trg_tache_check_etape_objectif_upd
BEFORE UPDATE OF id_etape, id_objectif ON tache
WHEN NEW.id_etape IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'RM-06: id_objectif incohérent avec id_etape')
    WHERE NEW.id_objectif IS NOT NULL
      AND NEW.id_objectif != (
          SELECT p.id_objectif
          FROM etape e
          JOIN programme p ON p.id_programme = e.id_programme
          WHERE e.id_etape = NEW.id_etape
      );
END;

-- 11. HISTORIQUE_TACHE (RM-07, RM-10)
CREATE TABLE IF NOT EXISTS historique_tache (
    id_historique TEXT PRIMARY KEY,
    id_tache TEXT NOT NULL,
    type_evenement TEXT NOT NULL CHECK (type_evenement IN ('changement_statut', 'report', 'replanification')),
    ancien_statut TEXT,
    nouveau_statut TEXT,
    ancienne_date_prevue TEXT,
    nouvelle_date_prevue TEXT,
    ancienne_heure_debut TEXT,
    nouvelle_heure_debut TEXT,
    date_modification TEXT NOT NULL,
    commentaire TEXT NOT NULL DEFAULT '',
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    FOREIGN KEY (id_tache) REFERENCES tache(id_tache) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_historique_tache
    ON historique_tache(id_tache, date_modification);

-- 12. BILAN (RM-08 : un bilan quotidien unique par utilisateur et date)
CREATE TABLE IF NOT EXISTS bilan (
    id_bilan TEXT PRIMARY KEY,
    id_utilisateur TEXT NOT NULL,
    date_bilan TEXT NOT NULL,
    commentaire_general TEXT NOT NULL DEFAULT '',
    date_validation TEXT,
    statut_bilan TEXT NOT NULL DEFAULT 'brouillon' CHECK (statut_bilan IN ('brouillon', 'valide')),
    date_modification TEXT NOT NULL,
    date_suppression TEXT,
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    UNIQUE (id_utilisateur, date_bilan),
    FOREIGN KEY (id_utilisateur) REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
);

-- 13. EVALUATION_BILAN
CREATE TABLE IF NOT EXISTS evaluation_bilan (
    id_evaluation TEXT PRIMARY KEY,
    id_bilan TEXT NOT NULL,
    id_tache TEXT NOT NULL,
    statut_evalue TEXT NOT NULL
        CHECK (statut_evalue IN ('terminee', 'partiellement_realisee', 'non_realisee', 'reportee')),
    commentaire TEXT NOT NULL DEFAULT '',
    date_evaluation TEXT NOT NULL,
    date_modification TEXT NOT NULL,
    etat_sync TEXT NOT NULL DEFAULT 'en_attente_creation'
        CHECK (etat_sync IN ('synchronise', 'en_attente_creation', 'en_attente_maj', 'conflit')),
    UNIQUE (id_bilan, id_tache),
    FOREIGN KEY (id_bilan) REFERENCES bilan(id_bilan) ON DELETE CASCADE,
    FOREIGN KEY (id_tache) REFERENCES tache(id_tache) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_eval_bilan_tache
    ON evaluation_bilan(id_tache);

-- 14. NOTIFICATION
CREATE TABLE IF NOT EXISTS notification (
    id_notification TEXT PRIMARY KEY,
    id_utilisateur TEXT NOT NULL,
    categorie TEXT NOT NULL CHECK (categorie IN ('tache', 'bilan', 'alerte')),
    contenu TEXT NOT NULL,
    date_programmee TEXT NOT NULL,
    date_envoi TEXT,
    statut TEXT NOT NULL DEFAULT 'programmee' CHECK (statut IN ('programmee', 'envoyee', 'annulee', 'lue')),
    FOREIGN KEY (id_utilisateur) REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notification_utilisateur_date
    ON notification(id_utilisateur, date_programmee, statut);

-- 15. SYNCHRONISATION (file d'attente locale des opérations)
CREATE TABLE IF NOT EXISTS synchronisation (
    id_operation TEXT PRIMARY KEY,
    id_utilisateur TEXT NOT NULL,
    type_entite TEXT NOT NULL,
    id_entite TEXT NOT NULL,
    type_action TEXT NOT NULL CHECK (type_action IN ('creation', 'modification', 'suppression')),
    payload_json TEXT NOT NULL DEFAULT '{}',
    date_operation TEXT NOT NULL,
    statut TEXT NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'en_cours', 'terminee', 'erreur', 'conflit')),
    details_erreur TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (id_utilisateur) REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sync_statut_date
    ON synchronisation(id_utilisateur, statut, date_operation);

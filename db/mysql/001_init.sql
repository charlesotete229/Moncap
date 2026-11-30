-- ============================================================================
-- Moncap - Schéma MySQL 8.0+ distant (Phase 2+ : Backend FastAPI & Sync)
-- Moteur InnoDB, encodage utf8mb4, aligné sur le Cahier des Charges v1.1
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE DATABASE IF NOT EXISTS moncap
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE moncap;

-- 1. UTILISATEUR
CREATE TABLE IF NOT EXISTS utilisateur (
    id_utilisateur CHAR(36) NOT NULL,
    nom VARCHAR(120) NOT NULL DEFAULT '',
    prenom VARCHAR(120) NOT NULL DEFAULT '',
    email VARCHAR(255) NULL,
    mot_de_passe_hash VARCHAR(255) NULL,
    mode_compte ENUM('local', 'distant') NOT NULL DEFAULT 'distant',
    statut_compte ENUM('actif', 'suspendu', 'supprime') NOT NULL DEFAULT 'actif',
    date_creation DATETIME(3) NOT NULL,
    date_modification DATETIME(3) NOT NULL,
    date_suppression DATETIME(3) NULL,
    PRIMARY KEY (id_utilisateur),
    UNIQUE KEY uq_utilisateur_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. PREFERENCE
CREATE TABLE IF NOT EXISTS preference (
    id_preference CHAR(36) NOT NULL,
    id_utilisateur CHAR(36) NOT NULL,
    theme ENUM('clair', 'sombre', 'auto') NOT NULL DEFAULT 'auto',
    premier_jour_semaine ENUM('lundi', 'dimanche') NOT NULL DEFAULT 'lundi',
    format_heure ENUM('24h', '12h') NOT NULL DEFAULT '24h',
    heure_bilan CHAR(5) NOT NULL DEFAULT '20:00',
    delai_verrouillage INT NOT NULL DEFAULT 60,
    ia_active TINYINT(1) NOT NULL DEFAULT 1,
    notif_taches_actives TINYINT(1) NOT NULL DEFAULT 1,
    notif_bilan_active TINYINT(1) NOT NULL DEFAULT 1,
    notif_alertes_actives TINYINT(1) NOT NULL DEFAULT 1,
    masquer_contenu_notif TINYINT(1) NOT NULL DEFAULT 0,
    date_modification DATETIME(3) NOT NULL,
    PRIMARY KEY (id_preference),
    UNIQUE KEY uq_preference_utilisateur (id_utilisateur),
    CONSTRAINT chk_pref_delai CHECK (delai_verrouillage >= 0),
    CONSTRAINT fk_pref_utilisateur FOREIGN KEY (id_utilisateur)
        REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. DISPONIBILITE_HABITUELLE
CREATE TABLE IF NOT EXISTS disponibilite_habituelle (
    id_disponibilite CHAR(36) NOT NULL,
    id_utilisateur CHAR(36) NOT NULL,
    jour_semaine TINYINT NOT NULL,
    heure_debut TIME NOT NULL,
    heure_fin TIME NOT NULL,
    actif TINYINT(1) NOT NULL DEFAULT 1,
    date_modification DATETIME(3) NOT NULL,
    date_suppression DATETIME(3) NULL,
    PRIMARY KEY (id_disponibilite),
    KEY idx_dispo_utilisateur (id_utilisateur, jour_semaine, date_suppression),
    CONSTRAINT chk_dispo_jour CHECK (jour_semaine BETWEEN 1 AND 7),
    CONSTRAINT chk_dispo_heures CHECK (heure_fin > heure_debut),
    CONSTRAINT fk_dispo_utilisateur FOREIGN KEY (id_utilisateur)
        REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. OBJECTIF
CREATE TABLE IF NOT EXISTS objectif (
    id_objectif CHAR(36) NOT NULL,
    id_utilisateur CHAR(36) NOT NULL,
    titre VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    categorie VARCHAR(100) NOT NULL DEFAULT 'personnel',
    type_periode ENUM('quotidien', 'hebdomadaire', 'mensuel', 'annuel') NOT NULL,
    date_debut DATE NULL,
    date_echeance DATE NULL,
    priorite ENUM('basse', 'moyenne', 'haute', 'critique') NOT NULL DEFAULT 'moyenne',
    resultat_attendu TEXT NOT NULL,
    mode_progression ENUM('etapes', 'manuel', 'jalons') NOT NULL DEFAULT 'etapes',
    progression_pourcent DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    statut ENUM('actif', 'suspendu', 'termine', 'abandonne') NOT NULL DEFAULT 'actif',
    date_creation DATETIME(3) NOT NULL,
    date_modification DATETIME(3) NOT NULL,
    date_suppression DATETIME(3) NULL,
    PRIMARY KEY (id_objectif),
    KEY idx_objectif_utilisateur_statut (id_utilisateur, statut, date_suppression),
    CONSTRAINT chk_objectif_titre CHECK (CHAR_LENGTH(TRIM(titre)) > 0),
    CONSTRAINT chk_objectif_dates CHECK (date_echeance IS NULL OR date_debut IS NULL OR date_echeance >= date_debut),
    CONSTRAINT chk_objectif_progression CHECK (progression_pourcent >= 0.00 AND progression_pourcent <= 100.00),
    CONSTRAINT fk_objectif_utilisateur FOREIGN KEY (id_utilisateur)
        REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. RECOMMANDATION_IA
CREATE TABLE IF NOT EXISTS recommandation_ia (
    id_recommandation CHAR(36) NOT NULL,
    id_utilisateur CHAR(36) NOT NULL,
    id_objectif CHAR(36) NULL,
    type_recommandation VARCHAR(100) NOT NULL,
    contenu TEXT NOT NULL,
    date_generation DATETIME(3) NOT NULL,
    statut_recommandation ENUM('en_attente', 'acceptee', 'refusee', 'ignoree') NOT NULL DEFAULT 'en_attente',
    contexte_analyse JSON NOT NULL,
    date_modification DATETIME(3) NOT NULL,
    date_suppression DATETIME(3) NULL,
    PRIMARY KEY (id_recommandation),
    KEY idx_rec_utilisateur (id_utilisateur, statut_recommandation, date_suppression),
    CONSTRAINT fk_rec_utilisateur FOREIGN KEY (id_utilisateur)
        REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE,
    CONSTRAINT fk_rec_objectif FOREIGN KEY (id_objectif)
        REFERENCES objectif(id_objectif) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. CONVERSATION_IA
CREATE TABLE IF NOT EXISTS conversation_ia (
    id_conversation CHAR(36) NOT NULL,
    id_utilisateur CHAR(36) NOT NULL,
    titre VARCHAR(255) NOT NULL DEFAULT 'Nouvelle conversation',
    date_creation DATETIME(3) NOT NULL,
    date_modification DATETIME(3) NOT NULL,
    date_suppression DATETIME(3) NULL,
    PRIMARY KEY (id_conversation),
    KEY idx_conv_utilisateur (id_utilisateur, date_suppression),
    CONSTRAINT fk_conv_utilisateur FOREIGN KEY (id_utilisateur)
        REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. MESSAGE_IA
CREATE TABLE IF NOT EXISTS message_ia (
    id_message CHAR(36) NOT NULL,
    id_conversation CHAR(36) NOT NULL,
    role ENUM('utilisateur', 'assistant', 'systeme') NOT NULL,
    contenu MEDIUMTEXT NOT NULL,
    date_envoi DATETIME(3) NOT NULL,
    metadonnees JSON NOT NULL,
    PRIMARY KEY (id_message),
    KEY idx_msg_conversation_date (id_conversation, date_envoi),
    CONSTRAINT fk_msg_conversation FOREIGN KEY (id_conversation)
        REFERENCES conversation_ia(id_conversation) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. PROGRAMME (RM-02, RM-03 : unicité d'un programme actif par objectif via colonne générée)
CREATE TABLE IF NOT EXISTS programme (
    id_programme CHAR(36) NOT NULL,
    id_objectif CHAR(36) NOT NULL,
    id_recommandation CHAR(36) NULL,
    id_conversation CHAR(36) NULL,
    numero_version INT NOT NULL,
    origine ENUM('manuelle', 'generation_ia', 'reajustement_ia') NOT NULL DEFAULT 'manuelle',
    statut ENUM('proposition', 'actif', 'archive', 'refuse') NOT NULL DEFAULT 'actif',
    date_creation DATETIME(3) NOT NULL,
    date_validation DATETIME(3) NULL,
    valide_par_utilisateur TINYINT(1) NOT NULL DEFAULT 0,
    date_modification DATETIME(3) NOT NULL,
    date_suppression DATETIME(3) NULL,
    active_objectif_guard CHAR(36) GENERATED ALWAYS AS (
        IF(statut = 'actif' AND date_suppression IS NULL, id_objectif, NULL)
    ) STORED,
    PRIMARY KEY (id_programme),
    UNIQUE KEY uq_programme_objectif_version (id_objectif, numero_version),
    UNIQUE KEY uq_programme_actif_objectif (active_objectif_guard),
    CONSTRAINT chk_programme_version CHECK (numero_version >= 1),
    CONSTRAINT fk_programme_objectif FOREIGN KEY (id_objectif)
        REFERENCES objectif(id_objectif) ON DELETE CASCADE,
    CONSTRAINT fk_programme_rec FOREIGN KEY (id_recommandation)
        REFERENCES recommandation_ia(id_recommandation) ON DELETE SET NULL,
    CONSTRAINT fk_programme_conv FOREIGN KEY (id_conversation)
        REFERENCES conversation_ia(id_conversation) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. ETAPE
CREATE TABLE IF NOT EXISTS etape (
    id_etape CHAR(36) NOT NULL,
    id_programme CHAR(36) NOT NULL,
    titre VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    ordre INT NOT NULL,
    date_debut_prevue DATE NULL,
    date_fin_prevue DATE NULL,
    statut ENUM('a_faire', 'en_cours', 'terminee', 'abandonnee') NOT NULL DEFAULT 'a_faire',
    date_modification DATETIME(3) NOT NULL,
    date_suppression DATETIME(3) NULL,
    PRIMARY KEY (id_etape),
    KEY idx_etape_programme_ordre (id_programme, ordre, date_suppression),
    CONSTRAINT chk_etape_titre CHECK (CHAR_LENGTH(TRIM(titre)) > 0),
    CONSTRAINT chk_etape_ordre CHECK (ordre >= 1),
    CONSTRAINT chk_etape_dates CHECK (date_fin_prevue IS NULL OR date_debut_prevue IS NULL OR date_fin_prevue >= date_debut_prevue),
    CONSTRAINT fk_etape_programme FOREIGN KEY (id_programme)
        REFERENCES programme(id_programme) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. TACHE
CREATE TABLE IF NOT EXISTS tache (
    id_tache CHAR(36) NOT NULL,
    id_utilisateur CHAR(36) NOT NULL,
    id_etape CHAR(36) NULL,
    id_objectif CHAR(36) NULL,
    id_tache_origine CHAR(36) NULL,
    titre VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    date_prevue DATE NULL,
    heure_debut TIME NULL,
    duree_estimee INT NULL,
    priorite ENUM('basse', 'moyenne', 'haute', 'critique') NOT NULL DEFAULT 'moyenne',
    statut ENUM('a_faire', 'en_cours', 'terminee', 'partiellement_realisee', 'non_realisee', 'remplacee') NOT NULL DEFAULT 'a_faire',
    origine ENUM('manuelle', 'generation_ia', 'reajustement_ia') NOT NULL DEFAULT 'manuelle',
    nb_reports INT NOT NULL DEFAULT 0,
    date_creation DATETIME(3) NOT NULL,
    date_modification DATETIME(3) NOT NULL,
    date_suppression DATETIME(3) NULL,
    PRIMARY KEY (id_tache),
    KEY idx_tache_utilisateur_date_statut (id_utilisateur, date_prevue, statut, date_suppression),
    KEY idx_tache_etape (id_etape, date_suppression),
    CONSTRAINT chk_tache_titre CHECK (CHAR_LENGTH(TRIM(titre)) > 0),
    CONSTRAINT chk_tache_duree CHECK (duree_estimee IS NULL OR duree_estimee > 0),
    CONSTRAINT chk_tache_reports CHECK (nb_reports >= 0),
    CONSTRAINT fk_tache_utilisateur FOREIGN KEY (id_utilisateur)
        REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE,
    CONSTRAINT fk_tache_etape FOREIGN KEY (id_etape)
        REFERENCES etape(id_etape) ON DELETE SET NULL,
    CONSTRAINT fk_tache_objectif FOREIGN KEY (id_objectif)
        REFERENCES objectif(id_objectif) ON DELETE SET NULL,
    CONSTRAINT fk_tache_origine FOREIGN KEY (id_tache_origine)
        REFERENCES tache(id_tache) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. HISTORIQUE_TACHE
CREATE TABLE IF NOT EXISTS historique_tache (
    id_historique CHAR(36) NOT NULL,
    id_tache CHAR(36) NOT NULL,
    type_evenement ENUM('changement_statut', 'report', 'replanification') NOT NULL,
    ancien_statut VARCHAR(40) NULL,
    nouveau_statut VARCHAR(40) NULL,
    ancienne_date_prevue DATE NULL,
    nouvelle_date_prevue DATE NULL,
    ancienne_heure_debut TIME NULL,
    nouvelle_heure_debut TIME NULL,
    date_modification DATETIME(3) NOT NULL,
    commentaire TEXT NOT NULL,
    PRIMARY KEY (id_historique),
    KEY idx_hist_tache_date (id_tache, date_modification),
    CONSTRAINT fk_hist_tache FOREIGN KEY (id_tache)
        REFERENCES tache(id_tache) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. BILAN
CREATE TABLE IF NOT EXISTS bilan (
    id_bilan CHAR(36) NOT NULL,
    id_utilisateur CHAR(36) NOT NULL,
    date_bilan DATE NOT NULL,
    commentaire_general TEXT NOT NULL,
    date_validation DATETIME(3) NULL,
    statut_bilan ENUM('brouillon', 'valide') NOT NULL DEFAULT 'brouillon',
    date_modification DATETIME(3) NOT NULL,
    date_suppression DATETIME(3) NULL,
    PRIMARY KEY (id_bilan),
    UNIQUE KEY uq_bilan_utilisateur_date (id_utilisateur, date_bilan),
    CONSTRAINT fk_bilan_utilisateur FOREIGN KEY (id_utilisateur)
        REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. EVALUATION_BILAN
CREATE TABLE IF NOT EXISTS evaluation_bilan (
    id_evaluation CHAR(36) NOT NULL,
    id_bilan CHAR(36) NOT NULL,
    id_tache CHAR(36) NOT NULL,
    statut_evalue ENUM('terminee', 'partiellement_realisee', 'non_realisee', 'reportee') NOT NULL,
    commentaire TEXT NOT NULL,
    date_evaluation DATETIME(3) NOT NULL,
    date_modification DATETIME(3) NOT NULL,
    PRIMARY KEY (id_evaluation),
    UNIQUE KEY uq_eval_bilan_tache (id_bilan, id_tache),
    KEY idx_eval_tache (id_tache),
    CONSTRAINT fk_eval_bilan FOREIGN KEY (id_bilan)
        REFERENCES bilan(id_bilan) ON DELETE CASCADE,
    CONSTRAINT fk_eval_tache FOREIGN KEY (id_tache)
        REFERENCES tache(id_tache) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. NOTIFICATION
CREATE TABLE IF NOT EXISTS notification (
    id_notification CHAR(36) NOT NULL,
    id_utilisateur CHAR(36) NOT NULL,
    categorie ENUM('tache', 'bilan', 'alerte') NOT NULL,
    contenu TEXT NOT NULL,
    date_programmee DATETIME(3) NOT NULL,
    date_envoi DATETIME(3) NULL,
    statut ENUM('programmee', 'envoyee', 'annulee', 'lue') NOT NULL DEFAULT 'programmee',
    PRIMARY KEY (id_notification),
    KEY idx_notif_utilisateur_date (id_utilisateur, date_programmee, statut),
    CONSTRAINT fk_notif_utilisateur FOREIGN KEY (id_utilisateur)
        REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 15. SYNCHRONISATION (journal d'audit / idempotence côté serveur)
CREATE TABLE IF NOT EXISTS synchronisation (
    id_operation CHAR(36) NOT NULL,
    id_utilisateur CHAR(36) NOT NULL,
    type_entite VARCHAR(64) NOT NULL,
    id_entite CHAR(36) NOT NULL,
    type_action ENUM('creation', 'modification', 'suppression') NOT NULL,
    date_operation DATETIME(3) NOT NULL,
    statut ENUM('appliquee', 'conflit', 'erreur') NOT NULL DEFAULT 'appliquee',
    details_erreur TEXT NOT NULL,
    PRIMARY KEY (id_operation),
    KEY idx_sync_utilisateur_date (id_utilisateur, date_operation),
    CONSTRAINT fk_sync_utilisateur FOREIGN KEY (id_utilisateur)
        REFERENCES utilisateur(id_utilisateur) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

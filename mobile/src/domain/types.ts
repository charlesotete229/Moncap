export type UUID = string;
export type ISODate = string; // YYYY-MM-DD
export type ISOTime = string; // HH:MM
export type ISODateTime = string; // UTC ISO-8601

export type ModeCompte = 'local' | 'distant';
export type StatutCompte = 'actif' | 'suspendu' | 'supprime';

export type ThemeMode = 'clair' | 'sombre' | 'auto';
export type PremierJourSemaine = 'lundi' | 'dimanche';
export type FormatHeure = '24h' | '12h';

export type TypePeriode = 'quotidien' | 'hebdomadaire' | 'mensuel' | 'annuel';
export type Priorite = 'basse' | 'moyenne' | 'haute' | 'critique';
export type ModeProgression = 'etapes' | 'manuel' | 'jalons';
export type StatutObjectif = 'actif' | 'suspendu' | 'termine' | 'abandonne';

export type OrigineDonnee = 'manuelle' | 'generation_ia' | 'reajustement_ia';
export type StatutProgramme = 'proposition' | 'actif' | 'archive' | 'refuse';
export type StatutEtape = 'a_faire' | 'en_cours' | 'terminee' | 'abandonnee';

export type StatutTache =
  | 'a_faire'
  | 'en_cours'
  | 'terminee'
  | 'partiellement_realisee'
  | 'non_realisee'
  | 'remplacee';

export type TypeEvenementTache = 'changement_statut' | 'report' | 'replanification';
export type StatutBilan = 'brouillon' | 'valide';
export type StatutEvaluationBilan =
  | 'terminee'
  | 'partiellement_realisee'
  | 'non_realisee'
  | 'reportee';

export type CategorieNotification = 'tache' | 'bilan' | 'alerte';
export type EtatSync = 'synchronise' | 'en_attente_creation' | 'en_attente_maj' | 'conflit';

export interface Utilisateur {
  id_utilisateur: UUID;
  nom: string;
  prenom: string;
  email: string | null;
  mode_compte: ModeCompte;
  statut_compte: StatutCompte;
  date_creation: ISODateTime;
  date_modification: ISODateTime;
  date_suppression: ISODateTime | null;
  etat_sync: EtatSync;
}

export interface Preference {
  id_preference: UUID;
  id_utilisateur: UUID;
  theme: ThemeMode;
  premier_jour_semaine: PremierJourSemaine;
  format_heure: FormatHeure;
  heure_bilan: ISOTime;
  delai_verrouillage: number;
  ia_active: number; // 0 | 1 SQLite
  notif_taches_actives: number;
  notif_bilan_active: number;
  notif_alertes_actives: number;
  masquer_contenu_notif: number;
  date_modification: ISODateTime;
  etat_sync: EtatSync;
}

export interface DisponibiliteHabituelle {
  id_disponibilite: UUID;
  id_utilisateur: UUID;
  jour_semaine: number; // 1..7
  heure_debut: ISOTime;
  heure_fin: ISOTime;
  actif: number;
  date_modification: ISODateTime;
  date_suppression: ISODateTime | null;
  etat_sync: EtatSync;
}

export interface Objectif {
  id_objectif: UUID;
  id_utilisateur: UUID;
  titre: string;
  description: string;
  categorie: string;
  type_periode: TypePeriode;
  date_debut: ISODate | null;
  date_echeance: ISODate | null;
  priorite: Priorite;
  resultat_attendu: string;
  mode_progression: ModeProgression;
  progression_pourcent: number;
  statut: StatutObjectif;
  date_creation: ISODateTime;
  date_modification: ISODateTime;
  date_suppression: ISODateTime | null;
  etat_sync: EtatSync;
}

export interface Tache {
  id_tache: UUID;
  id_utilisateur: UUID;
  id_etape: UUID | null;
  id_objectif: UUID | null;
  id_tache_origine: UUID | null;
  titre: string;
  description: string;
  date_prevue: ISODate | null;
  heure_debut: ISOTime | null;
  duree_estimee: number | null;
  priorite: Priorite;
  statut: StatutTache;
  origine: OrigineDonnee;
  nb_reports: number;
  date_creation: ISODateTime;
  date_modification: ISODateTime;
  date_suppression: ISODateTime | null;
  etat_sync: EtatSync;
}

export interface HistoriqueTache {
  id_historique: UUID;
  id_tache: UUID;
  type_evenement: TypeEvenementTache;
  ancien_statut: string | null;
  nouveau_statut: string | null;
  ancienne_date_prevue: ISODate | null;
  nouvelle_date_prevue: ISODate | null;
  ancienne_heure_debut: ISOTime | null;
  nouvelle_heure_debut: ISOTime | null;
  date_modification: ISODateTime;
  commentaire: string;
  etat_sync: EtatSync;
}

export interface Bilan {
  id_bilan: UUID;
  id_utilisateur: UUID;
  date_bilan: ISODate;
  commentaire_general: string;
  date_validation: ISODateTime | null;
  statut_bilan: StatutBilan;
  date_modification: ISODateTime;
  date_suppression: ISODateTime | null;
  etat_sync: EtatSync;
}

export interface EvaluationBilan {
  id_evaluation: UUID;
  id_bilan: UUID;
  id_tache: UUID;
  statut_evalue: StatutEvaluationBilan;
  commentaire: string;
  date_evaluation: ISODateTime;
  date_modification: ISODateTime;
  etat_sync: EtatSync;
}

export interface Programme {
  id_programme: UUID;
  id_objectif: UUID;
  id_recommandation: UUID | null;
  id_conversation: UUID | null;
  numero_version: number;
  origine: OrigineDonnee;
  statut: StatutProgramme;
  date_creation: ISODateTime;
  date_validation: ISODateTime | null;
  valide_par_utilisateur: number;
  date_modification: ISODateTime;
  date_suppression: ISODateTime | null;
  etat_sync: EtatSync;
}

export interface Etape {
  id_etape: UUID;
  id_programme: UUID;
  titre: string;
  description: string;
  ordre: number;
  date_debut_prevue: ISODate | null;
  date_fin_prevue: ISODate | null;
  statut: StatutEtape;
  date_modification: ISODateTime;
  date_suppression: ISODateTime | null;
  etat_sync: EtatSync;
}


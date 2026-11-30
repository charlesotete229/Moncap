import type { EvaluationBilan, StatutEvaluationBilan } from './types.ts';

export interface ProductivityStats {
  totalEvaluees: number;
  terminees: number;
  partielles: number;
  nonRealisees: number;
  reportees: number;
  /** Taux pondéré selon RM-11 et RM-12 (null si aucune évaluation clôturée). */
  tauxRealisationPondere: number | null;
  /** Taux de report distinct sur l'ensemble des évaluations enregistrées. */
  tauxReport: number | null;
}

const POIDS_EVALUATION: Record<Exclude<StatutEvaluationBilan, 'reportee'>, number> = {
  terminee: 1,
  partiellement_realisee: 0.5,
  non_realisee: 0,
};

/**
 * Calcule les indicateurs de productivité d'une période à partir des évaluations de bilan.
 * RM-11 : les tâches reportées sont suivies séparément sans fausser le taux de réussite final.
 * RM-12 : (terminées + 0.5 * partielles) / (terminées + partielles + non réalisées) * 100.
 */
export function computeProductivityStats(
  evaluations: ReadonlyArray<Pick<EvaluationBilan, 'statut_evalue'>>
): ProductivityStats {
  let terminees = 0;
  let partielles = 0;
  let nonRealisees = 0;
  let reportees = 0;

  for (const item of evaluations) {
    switch (item.statut_evalue) {
      case 'terminee':
        terminees += 1;
        break;
      case 'partiellement_realisee':
        partielles += 1;
        break;
      case 'non_realisee':
        nonRealisees += 1;
        break;
      case 'reportee':
        reportees += 1;
        break;
    }
  }

  const cloturees = terminees + partielles + nonRealisees;
  const totalEvaluees = cloturees + reportees;

  const tauxRealisationPondere =
    cloturees > 0
      ? Number(
          (
            ((terminees * POIDS_EVALUATION.terminee +
              partielles * POIDS_EVALUATION.partiellement_realisee +
              nonRealisees * POIDS_EVALUATION.non_realisee) /
              cloturees) *
            100
          ).toFixed(2)
        )
      : null;

  const tauxReport =
    totalEvaluees > 0 ? Number(((reportees / totalEvaluees) * 100).toFixed(2)) : null;

  return {
    totalEvaluees,
    terminees,
    partielles,
    nonRealisees,
    reportees,
    tauxRealisationPondere,
    tauxReport,
  };
}

/**
 * Valide la cohérence des dates et de la durée d'une entité (Section 4.1).
 */
export function validateDateRangeAndDuration(params: {
  titre: string;
  dateDebut?: string | null;
  dateFin?: string | null;
  dureeEstimee?: number | null;
}): string[] {
  const errors: string[] = [];

  if (params.titre.trim().length === 0) {
    errors.push('Le titre ne peut pas être vide.');
  }

  if (params.dateDebut && params.dateFin && params.dateFin < params.dateDebut) {
    errors.push('La date de fin ne peut pas précéder la date de début.');
  }

  if (params.dureeEstimee !== undefined && params.dureeEstimee !== null && params.dureeEstimee <= 0) {
    errors.push('La durée estimée doit être strictement positive.');
  }

  return errors;
}

import type { DbAdapter } from '../db/adapter.ts';
import type { ISODate, ISOTime, Priorite, UUID } from '../domain/types.ts';
import {
  createEtape,
  createProgramme,
  type Etape,
  type Programme,
} from '../repositories/programmeRepository.ts';
import {
  applyReajustement,
  type ReajustementResult,
} from '../repositories/reajustementRepository.ts';
import {
  saveRecommandationLocally,
  updateRecommandationStatutLocally,
  type StatutRecommandation,
} from '../repositories/recommandationRepository.ts';
import type { FetchLike } from './syncService.ts';

export interface AiSuggestedTask {
  titre: string;
  duree_estimee: number;
  priorite: Priorite;
}

export interface AiSuggestedStep {
  ordre: number;
  titre: string;
  description: string;
  taches: AiSuggestedTask[];
}

export interface AiProgrammePropositionResponse {
  needs_clarification: boolean;
  questions: string[];
  id_programme: string | null;
  numero_version: number | null;
  statut: 'proposition';
  origine: 'generation_ia';
  resume: string;
  etapes: AiSuggestedStep[];
}

export interface AiChatReply {
  id_conversation: string;
  id_message: string;
  reponse: string;
  donnees_utilisees: string[];
  mode_moteur: 'llm_externe' | 'assistant_structure';
}

async function postJson<T>(
  url: string,
  token: string,
  body: Record<string, unknown>,
  fetchFn?: FetchLike
): Promise<T> {
  const fetcher = fetchFn ?? fetch;
  const res = await fetcher(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : `Erreur HTTP ${res.status}`;
    throw new Error(detail);
  }
  return data as T;
}

export async function generateAiProgrammeProposition(params: {
  apiBaseUrl: string;
  token: string;
  idObjectif?: UUID | null;
  descriptionObjectif: string;
  niveau?: string;
  disponibiliteHebdoHeures?: number;
  contraintes?: string;
  fetchFn?: FetchLike;
}): Promise<AiProgrammePropositionResponse> {
  const baseUrl = params.apiBaseUrl.replace(/\/+$/, '');
  return postJson<AiProgrammePropositionResponse>(
    `${baseUrl}/api/v1/ai/programmes/generate`,
    params.token,
    {
      id_objectif: params.idObjectif ?? null,
      description_objectif: params.descriptionObjectif.trim(),
      niveau: params.niveau?.trim() || null,
      disponibilite_hebdo_heures: params.disponibiliteHebdoHeures ?? null,
      contraintes: (params.contraintes ?? '').trim(),
    },
    params.fetchFn
  );
}

/**
 * Enregistre la proposition IA dans SQLite au statut `proposition` sans l'activer (RM-04).
 */
export async function saveAiProgrammePropositionLocally(
  db: DbAdapter,
  userId: UUID,
  objectifId: UUID,
  proposition: AiProgrammePropositionResponse
): Promise<{ programme: Programme; etapes: Etape[] }> {
  const programme = await createProgramme(db, userId, {
    id_objectif: objectifId,
    activateImmediately: false,
    origine: 'generation_ia',
  });

  const etapes: Etape[] = [];
  for (const step of proposition.etapes) {
    const created = await createEtape(db, userId, {
      id_programme: programme.id_programme,
      titre: step.titre,
      description: step.description,
      ordre: step.ordre,
    });
    etapes.push(created);
  }

  return { programme, etapes };
}

export async function sendAiChatMessage(params: {
  apiBaseUrl: string;
  token: string;
  message: string;
  idConversation?: string | null;
  fetchFn?: FetchLike;
}): Promise<AiChatReply> {
  const baseUrl = params.apiBaseUrl.replace(/\/+$/, '');
  return postJson<AiChatReply>(
    `${baseUrl}/api/v1/ai/chat`,
    params.token,
    {
      id_conversation: params.idConversation ?? null,
      message: params.message.trim(),
    },
    params.fetchFn
  );
}

export interface AiRecommendationDto {
  id_recommandation: string;
  id_objectif: string | null;
  type_recommandation: string;
  contenu: string;
  statut_recommandation: StatutRecommandation;
  limites_donnees: string | null;
  date_generation: string;
}

export interface AiReajustementTaskProposal {
  id_tache_origine: string | null;
  titre: string;
  description: string;
  date_prevue: ISODate;
  heure_debut: ISOTime | null;
  duree_estimee: number;
  priorite: Priorite;
}

export interface AiReajustementProposal {
  id_programme_proposition: string;
  id_recommandation: string;
  id_objectif: string;
  numero_version_proposee: number;
  statut: 'proposition';
  resume: string;
  taches_impactees_count: number;
  nouvelles_taches: AiReajustementTaskProposal[];
}

export async function analyzeAndSaveRecommendations(
  db: DbAdapter,
  userId: UUID,
  params: { apiBaseUrl: string; token: string; fetchFn?: FetchLike }
): Promise<AiRecommendationDto[]> {
  const baseUrl = params.apiBaseUrl.replace(/\/+$/, '');
  const items = await postJson<AiRecommendationDto[]>(
    `${baseUrl}/api/v1/ai/recommendations/analyze`,
    params.token,
    {},
    params.fetchFn
  );
  for (const item of items) {
    await saveRecommandationLocally(db, userId, item);
  }
  return items;
}

export async function decideRecommendation(
  db: DbAdapter,
  userId: UUID,
  params: {
    apiBaseUrl: string;
    token: string;
    idRecommandation: UUID;
    statut: Exclude<StatutRecommandation, 'en_attente'>;
    fetchFn?: FetchLike;
  }
): Promise<void> {
  const fetcher = params.fetchFn ?? fetch;
  const baseUrl = params.apiBaseUrl.replace(/\/+$/, '');
  const res = await fetcher(
    `${baseUrl}/api/v1/ai/recommendations/${params.idRecommandation}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({ statut_recommandation: params.statut }),
    }
  );
  if (!res.ok) {
    throw new Error(`Erreur HTTP ${res.status}`);
  }
  await updateRecommandationStatutLocally(db, userId, params.idRecommandation, params.statut);
}

export async function proposeAiReajustement(params: {
  apiBaseUrl: string;
  token: string;
  idObjectif: UUID;
  dateReference?: ISODate;
  disponibiliteHebdoHeures?: number;
  contraintes?: string;
  fetchFn?: FetchLike;
}): Promise<AiReajustementProposal> {
  const baseUrl = params.apiBaseUrl.replace(/\/+$/, '');
  return postJson<AiReajustementProposal>(
    `${baseUrl}/api/v1/ai/reajustements/propose`,
    params.token,
    {
      id_objectif: params.idObjectif,
      date_reference: params.dateReference ?? null,
      disponibilite_hebdo_heures: params.disponibiliteHebdoHeures ?? null,
      contraintes: (params.contraintes ?? '').trim(),
    },
    params.fetchFn
  );
}

/**
 * Applique un réajustement validé par l'utilisateur localement (RM-15) et côté serveur (RM-04).
 */
export async function acceptAndApplyAiReajustement(
  db: DbAdapter,
  userId: UUID,
  params: {
    apiBaseUrl: string;
    token: string;
    proposal: AiReajustementProposal;
    fetchFn?: FetchLike;
  }
): Promise<ReajustementResult> {
  const baseUrl = params.apiBaseUrl.replace(/\/+$/, '');
  await postJson(
    `${baseUrl}/api/v1/ai/reajustements/apply`,
    params.token,
    {
      id_objectif: params.proposal.id_objectif,
      id_programme_proposition: params.proposal.id_programme_proposition,
      id_recommandation: params.proposal.id_recommandation,
      nouvelles_taches: params.proposal.nouvelles_taches,
    },
    params.fetchFn
  );

  const localResult = await applyReajustement(db, userId, {
    id_objectif: params.proposal.id_objectif,
    origine: 'reajustement_ia',
    nouvellesTaches: params.proposal.nouvelles_taches.map((t) => ({
      titre: t.titre,
      description: t.description,
      date_prevue: t.date_prevue,
      heure_debut: t.heure_debut,
      duree_estimee: t.duree_estimee,
      priorite: t.priorite,
      id_tache_origine: t.id_tache_origine,
    })),
  });

  if (params.proposal.id_recommandation) {
    await updateRecommandationStatutLocally(
      db,
      userId,
      params.proposal.id_recommandation,
      'acceptee'
    ).catch(() => {});
  }

  return localResult;
}

from datetime import date, datetime, time
from typing import Any, Literal

from pydantic import BaseModel, EmailStr, Field


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    nom: str = Field(default="", max_length=120)
    prenom: str = Field(default="", max_length=120)
    local_user_id: str | None = Field(default=None, max_length=36)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class UserPublic(BaseModel):
    id_utilisateur: str
    nom: str
    prenom: str
    email: str | None
    mode_compte: str
    statut_compte: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


class ObjectifCreate(BaseModel):
    id_objectif: str | None = None
    titre: str = Field(min_length=1, max_length=255)
    description: str = ""
    categorie: str = "personnel"
    type_periode: Literal["quotidien", "hebdomadaire", "mensuel", "annuel"]
    date_debut: date | None = None
    date_echeance: date | None = None
    priorite: Literal["basse", "moyenne", "haute", "critique"] = "moyenne"
    resultat_attendu: str = ""
    mode_progression: Literal["etapes", "manuel", "jalons"] = "etapes"


class ObjectifUpdate(BaseModel):
    titre: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    categorie: str | None = None
    type_periode: Literal["quotidien", "hebdomadaire", "mensuel", "annuel"] | None = None
    date_debut: date | None = None
    date_echeance: date | None = None
    priorite: Literal["basse", "moyenne", "haute", "critique"] | None = None
    resultat_attendu: str | None = None
    progression_pourcent: float | None = Field(default=None, ge=0, le=100)
    statut: Literal["actif", "suspendu", "termine", "abandonne"] | None = None


class ObjectifOut(BaseModel):
    id_objectif: str
    id_utilisateur: str
    titre: str
    description: str
    categorie: str
    type_periode: str
    date_debut: date | None
    date_echeance: date | None
    priorite: str
    resultat_attendu: str
    mode_progression: str
    progression_pourcent: float
    statut: str
    date_creation: datetime
    date_modification: datetime


class TacheCreate(BaseModel):
    id_tache: str | None = None
    titre: str = Field(min_length=1, max_length=255)
    description: str = ""
    id_etape: str | None = None
    id_objectif: str | None = None
    date_prevue: date | None = None
    heure_debut: time | None = None
    duree_estimee: int | None = Field(default=None, gt=0)
    priorite: Literal["basse", "moyenne", "haute", "critique"] = "moyenne"
    origine: Literal["manuelle", "generation_ia", "reajustement_ia"] = "manuelle"


class TacheUpdate(BaseModel):
    titre: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = None
    date_prevue: date | None = None
    heure_debut: time | None = None
    duree_estimee: int | None = Field(default=None, gt=0)
    priorite: Literal["basse", "moyenne", "haute", "critique"] | None = None
    statut: Literal[
        "a_faire",
        "en_cours",
        "terminee",
        "partiellement_realisee",
        "non_realisee",
        "remplacee",
    ] | None = None


class TacheReportRequest(BaseModel):
    nouvelle_date_prevue: date
    nouvelle_heure_debut: time | None = None
    commentaire: str = ""


class TacheOut(BaseModel):
    id_tache: str
    id_utilisateur: str
    id_etape: str | None
    id_objectif: str | None
    titre: str
    description: str
    date_prevue: date | None
    heure_debut: time | None
    duree_estimee: int | None
    priorite: str
    statut: str
    origine: str
    nb_reports: int
    date_creation: datetime
    date_modification: datetime


class SyncOperationIn(BaseModel):
    id_operation: str
    type_entite: Literal["objectif", "tache", "preference", "programme", "etape", "bilan", "utilisateur"]
    id_entite: str
    type_action: Literal["creation", "modification", "suppression"]
    date_operation: datetime
    base_date_modification: datetime | None = None
    payload: dict[str, Any] = Field(default_factory=dict)


class SyncPushRequest(BaseModel):
    operations: list[SyncOperationIn]


class SyncConflictOut(BaseModel):
    id_operation: str
    type_entite: str
    id_entite: str
    raison: str
    server_date_modification: datetime


class SyncPushResponse(BaseModel):
    applied_ids: list[str]
    skipped_idempotent_ids: list[str]
    conflicts: list[SyncConflictOut]


class SyncPullResponse(BaseModel):
    server_time: datetime
    preference: dict[str, Any] | None = None
    objectifs: list[dict[str, Any]]
    programmes: list[dict[str, Any]] = Field(default_factory=list)
    etapes: list[dict[str, Any]] = Field(default_factory=list)
    taches: list[dict[str, Any]]
    bilans: list[dict[str, Any]] = Field(default_factory=list)


class AiProgrammeGenerateRequest(BaseModel):
    id_objectif: str | None = None
    description_objectif: str = Field(min_length=3, max_length=1500)
    niveau: str | None = Field(default=None, max_length=100)
    disponibilite_hebdo_heures: float | None = Field(default=None, gt=0, le=100)
    date_echeance: date | None = None
    contraintes: str = Field(default="", max_length=500)


class AiSuggestedTaskOut(BaseModel):
    titre: str
    duree_estimee: int
    priorite: Literal["basse", "moyenne", "haute", "critique"] = "moyenne"


class AiSuggestedStepOut(BaseModel):
    ordre: int
    titre: str
    description: str
    taches: list[AiSuggestedTaskOut] = Field(default_factory=list)


class AiProgrammeGenerateResponse(BaseModel):
    needs_clarification: bool = False
    questions: list[str] = Field(default_factory=list)
    id_programme: str | None = None
    numero_version: int | None = None
    statut: Literal["proposition"] = "proposition"
    origine: Literal["generation_ia"] = "generation_ia"
    resume: str = ""
    etapes: list[AiSuggestedStepOut] = Field(default_factory=list)


class AiChatRequest(BaseModel):
    id_conversation: str | None = None
    message: str = Field(min_length=1, max_length=2000)


class AiChatResponse(BaseModel):
    id_conversation: str
    id_message: str
    reponse: str
    donnees_utilisees: list[str] = Field(default_factory=list)
    mode_moteur: Literal["llm_externe", "assistant_structure"] = "assistant_structure"


class AiConversationOut(BaseModel):
    id_conversation: str
    titre: str
    date_creation: datetime
    date_modification: datetime


class AiMessageOut(BaseModel):
    id_message: str
    role: str
    contenu: str
    date_envoi: datetime


class AiRecommendationOut(BaseModel):
    id_recommandation: str
    id_objectif: str | None
    type_recommandation: str
    contenu: str
    statut_recommandation: Literal["en_attente", "acceptee", "refusee", "ignoree"]
    limites_donnees: str | None = None
    date_generation: datetime


class AiRecommendationDecisionRequest(BaseModel):
    statut_recommandation: Literal["acceptee", "refusee", "ignoree"]


class AiReajustementProposeRequest(BaseModel):
    id_objectif: str
    date_reference: date | None = None
    disponibilite_hebdo_heures: float | None = Field(default=None, gt=0, le=100)
    contraintes: str = Field(default="", max_length=500)


class AiReajustementTaskProposal(BaseModel):
    id_tache_origine: str | None = None
    titre: str
    description: str = ""
    date_prevue: date
    heure_debut: time | None = None
    duree_estimee: int = Field(default=45, gt=0)
    priorite: Literal["basse", "moyenne", "haute", "critique"] = "moyenne"


class AiReajustementProposeResponse(BaseModel):
    id_programme_proposition: str
    id_recommandation: str
    id_objectif: str
    numero_version_proposee: int
    statut: Literal["proposition"] = "proposition"
    resume: str
    taches_impactees_count: int
    nouvelles_taches: list[AiReajustementTaskProposal]


class AiReajustementApplyRequest(BaseModel):
    id_objectif: str
    id_programme_proposition: str | None = None
    id_recommandation: str | None = None
    nouvelles_taches: list[AiReajustementTaskProposal]


class AiReajustementApplyResponse(BaseModel):
    ancien_programme_id: str
    nouveau_programme_id: str
    nouveau_numero_version: int
    taches_remplacees: int
    taches_creees: list[str]

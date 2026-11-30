from datetime import date
import json
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import (
    ConversationIA,
    Etape,
    HistoriqueTache,
    MessageIA,
    Objectif,
    Programme,
    RecommandationIA,
    Tache,
    Utilisateur,
)
from app.db.session import get_db, utc_now
from app.schemas.api import (
    AiChatRequest,
    AiChatResponse,
    AiConversationOut,
    AiMessageOut,
    AiProgrammeGenerateRequest,
    AiProgrammeGenerateResponse,
    AiReajustementApplyRequest,
    AiReajustementApplyResponse,
    AiReajustementProposeRequest,
    AiReajustementProposeResponse,
    AiRecommendationDecisionRequest,
    AiRecommendationOut,
)
from app.services.ai_service import (
    analyze_user_productivity_recommendations,
    build_minimal_user_context,
    build_reajustement_tasks,
    check_clarification_questions,
    generate_chat_reply,
    synthesize_programme_proposal,
)

router = APIRouter(prefix="/api/v1/ai", tags=["ai"])


@router.post("/programmes/generate", response_model=AiProgrammeGenerateResponse)
def generate_programme_proposition(
    payload: AiProgrammeGenerateRequest,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> AiProgrammeGenerateResponse:
    """
    Génère un programme structuré au statut `proposition` (RM-04, RM-05).
    Ne l'active jamais automatiquement sans validation explicite de l'utilisateur.
    """
    if payload.id_objectif:
        objectif = db.scalar(
            select(Objectif).where(
                Objectif.id_objectif == payload.id_objectif,
                Objectif.id_utilisateur == current_user.id_utilisateur,
                Objectif.date_suppression.is_(None),
            )
        )
        if not objectif:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Objectif introuvable ou accès non autorisé.",
            )

    questions = check_clarification_questions(payload)
    if questions:
        return AiProgrammeGenerateResponse(
            needs_clarification=True,
            questions=questions,
            resume="Quelques précisions sont nécessaires pour proposer un programme réaliste.",
        )

    resume, suggested_steps = synthesize_programme_proposal(payload)
    programme_id: str | None = None
    next_version: int | None = None

    if payload.id_objectif:
        now = utc_now()
        max_ver = db.scalar(
            select(func.max(Programme.numero_version)).where(
                Programme.id_objectif == payload.id_objectif
            )
        )
        next_version = int(max_ver or 0) + 1
        programme_id = str(uuid.uuid4())

        programme = Programme(
            id_programme=programme_id,
            id_objectif=payload.id_objectif,
            numero_version=next_version,
            origine="generation_ia",
            statut="proposition",
            date_creation=now,
            date_validation=None,
            valide_par_utilisateur=False,
            date_modification=now,
        )
        db.add(programme)

        for step in suggested_steps:
            db.add(
                Etape(
                    id_etape=str(uuid.uuid4()),
                    id_programme=programme_id,
                    titre=step.titre,
                    description=step.description,
                    ordre=step.ordre,
                    statut="a_faire",
                    date_modification=now,
                )
            )
        db.commit()

    return AiProgrammeGenerateResponse(
        needs_clarification=False,
        questions=[],
        id_programme=programme_id,
        numero_version=next_version,
        statut="proposition",
        origine="generation_ia",
        resume=resume,
        etapes=suggested_steps,
    )


@router.post("/chat", response_model=AiChatResponse)
def chat_with_assistant(
    payload: AiChatRequest,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> AiChatResponse:
    """Assistant conversationnel IA contextualisé et isolé par utilisateur (3.11, RM-01, RM-20)."""
    now = utc_now()
    conv: ConversationIA | None = None

    if payload.id_conversation:
        conv = db.scalar(
            select(ConversationIA).where(
                ConversationIA.id_conversation == payload.id_conversation,
                ConversationIA.id_utilisateur == current_user.id_utilisateur,
                ConversationIA.date_suppression.is_(None),
            )
        )
        if not conv:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation introuvable.",
            )
    else:
        conv = ConversationIA(
            id_conversation=str(uuid.uuid4()),
            id_utilisateur=current_user.id_utilisateur,
            titre=payload.message.strip()[:80] or "Nouvelle conversation",
            date_creation=now,
            date_modification=now,
        )
        db.add(conv)
        db.flush()

    user_msg = MessageIA(
        id_message=str(uuid.uuid4()),
        id_conversation=conv.id_conversation,
        role="utilisateur",
        contenu=payload.message.strip(),
        date_envoi=now,
        metadonnees="{}",
    )
    db.add(user_msg)

    context = build_minimal_user_context(db, current_user.id_utilisateur)
    reply_text, used_data, engine_mode = generate_chat_reply(payload.message, context)

    reply_id = str(uuid.uuid4())
    assistant_msg = MessageIA(
        id_message=reply_id,
        id_conversation=conv.id_conversation,
        role="assistant",
        contenu=reply_text,
        date_envoi=utc_now(),
        metadonnees=json.dumps({"donnees_utilisees": used_data, "mode": engine_mode}),
    )
    conv.date_modification = utc_now()
    db.add(assistant_msg)
    db.commit()

    return AiChatResponse(
        id_conversation=conv.id_conversation,
        id_message=reply_id,
        reponse=reply_text,
        donnees_utilisees=used_data,
        mode_moteur="llm_externe" if engine_mode == "llm_externe" else "assistant_structure",
    )


@router.get("/conversations", response_model=list[AiConversationOut])
def list_conversations(
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> list[AiConversationOut]:
    rows = db.scalars(
        select(ConversationIA)
        .where(
            ConversationIA.id_utilisateur == current_user.id_utilisateur,
            ConversationIA.date_suppression.is_(None),
        )
        .order_by(ConversationIA.date_modification.desc())
    ).all()
    return [
        AiConversationOut(
            id_conversation=c.id_conversation,
            titre=c.titre,
            date_creation=c.date_creation,
            date_modification=c.date_modification,
        )
        for c in rows
    ]


@router.get("/conversations/{conversation_id}/messages", response_model=list[AiMessageOut])
def list_conversation_messages(
    conversation_id: str,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> list[AiMessageOut]:
    conv = db.scalar(
        select(ConversationIA).where(
            ConversationIA.id_conversation == conversation_id,
            ConversationIA.id_utilisateur == current_user.id_utilisateur,
            ConversationIA.date_suppression.is_(None),
        )
    )
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation introuvable.")

    msgs = db.scalars(
        select(MessageIA)
        .where(MessageIA.id_conversation == conversation_id)
        .order_by(MessageIA.date_envoi.asc())
    ).all()
    return [
        AiMessageOut(
            id_message=m.id_message,
            role=m.role,
            contenu=m.contenu,
            date_envoi=m.date_envoi,
        )
        for m in msgs
    ]


def _rec_to_out(rec: RecommandationIA) -> AiRecommendationOut:
    limites: str | None = None
    try:
        ctx = json.loads(rec.contexte_analyse)
        limites = ctx.get("limites_donnees")
    except Exception:
        limites = None
    return AiRecommendationOut(
        id_recommandation=rec.id_recommandation,
        id_objectif=rec.id_objectif,
        type_recommandation=rec.type_recommandation,
        contenu=rec.contenu,
        statut_recommandation=rec.statut_recommandation,  # type: ignore[arg-type]
        limites_donnees=limites,
        date_generation=rec.date_generation,
    )


@router.post("/recommendations/analyze", response_model=list[AiRecommendationOut])
def analyze_and_create_recommendations(
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> list[AiRecommendationOut]:
    """Analyse les bilans/retards/reports de l'utilisateur et crée des recommandations (3.9, RM-14)."""
    now = utc_now()
    items = analyze_user_productivity_recommendations(
        db, current_user.id_utilisateur, today=now.date()
    )
    created: list[RecommandationIA] = []
    for item in items:
        rec = RecommandationIA(
            id_recommandation=str(uuid.uuid4()),
            id_utilisateur=current_user.id_utilisateur,
            id_objectif=item["id_objectif"],
            type_recommandation=item["type_recommandation"],
            contenu=item["contenu"],
            date_generation=now,
            statut_recommandation="en_attente",
            contexte_analyse=json.dumps(item["contexte"], ensure_ascii=False),
            date_modification=now,
        )
        db.add(rec)
        created.append(rec)
    db.commit()
    return [_rec_to_out(r) for r in created]


@router.get("/recommendations", response_model=list[AiRecommendationOut])
def list_recommendations(
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> list[AiRecommendationOut]:
    rows = db.scalars(
        select(RecommandationIA)
        .where(
            RecommandationIA.id_utilisateur == current_user.id_utilisateur,
            RecommandationIA.date_suppression.is_(None),
        )
        .order_by(RecommandationIA.date_generation.desc())
    ).all()
    return [_rec_to_out(r) for r in rows]


@router.patch("/recommendations/{recommandation_id}", response_model=AiRecommendationOut)
def decide_recommendation(
    recommandation_id: str,
    payload: AiRecommendationDecisionRequest,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> AiRecommendationOut:
    """Permet d'accepter, refuser ou ignorer une recommandation (RM-14)."""
    rec = db.scalar(
        select(RecommandationIA).where(
            RecommandationIA.id_recommandation == recommandation_id,
            RecommandationIA.id_utilisateur == current_user.id_utilisateur,
            RecommandationIA.date_suppression.is_(None),
        )
    )
    if not rec:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Recommandation introuvable.",
        )
    rec.statut_recommandation = payload.statut_recommandation
    rec.date_modification = utc_now()
    db.commit()
    db.refresh(rec)
    return _rec_to_out(rec)


def _find_remaining_tasks_for_programme(
    db: Session, user_id: str, objectif_id: str, programme_id: str
) -> list[Tache]:
    etape_ids = db.scalars(
        select(Etape.id_etape).where(
            Etape.id_programme == programme_id, Etape.date_suppression.is_(None)
        )
    ).all()
    tasks = db.scalars(
        select(Tache)
        .where(
            Tache.id_utilisateur == user_id,
            Tache.date_suppression.is_(None),
            Tache.statut.in_(["a_faire", "en_cours"]),
        )
        .order_by(Tache.date_prevue.asc())
    ).all()
    etape_set = set(etape_ids)
    return [
        t
        for t in tasks
        if (t.id_etape in etape_set) or (t.id_etape is None and t.id_objectif == objectif_id)
    ]


@router.post("/reajustements/propose", response_model=AiReajustementProposeResponse)
def propose_reajustement(
    payload: AiReajustementProposeRequest,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> AiReajustementProposeResponse:
    """
    Propose un réajustement au statut `proposition` (3.10, 8.5, RM-04).
    Aucune modification n'est appliquée au programme actif ni aux tâches avant validation.
    """
    objectif = db.scalar(
        select(Objectif).where(
            Objectif.id_objectif == payload.id_objectif,
            Objectif.id_utilisateur == current_user.id_utilisateur,
            Objectif.date_suppression.is_(None),
        )
    )
    if not objectif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Objectif introuvable.")

    active_prog = db.scalar(
        select(Programme).where(
            Programme.id_objectif == objectif.id_objectif,
            Programme.statut == "actif",
            Programme.date_suppression.is_(None),
        )
    )
    if not active_prog:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Aucun programme actif à réajuster pour cet objectif.",
        )

    now = utc_now()
    ref_date = payload.date_reference or now.date()
    remaining = _find_remaining_tasks_for_programme(
        db, current_user.id_utilisateur, objectif.id_objectif, active_prog.id_programme
    )
    proposed_tasks = build_reajustement_tasks(
        remaining, ref_date, payload.disponibilite_hebdo_heures
    )

    max_ver = db.scalar(
        select(func.max(Programme.numero_version)).where(
            Programme.id_objectif == objectif.id_objectif
        )
    )
    next_ver = int(max_ver or 0) + 1
    prop_prog_id = str(uuid.uuid4())
    db.add(
        Programme(
            id_programme=prop_prog_id,
            id_objectif=objectif.id_objectif,
            numero_version=next_ver,
            origine="reajustement_ia",
            statut="proposition",
            date_creation=now,
            date_validation=None,
            valide_par_utilisateur=False,
            date_modification=now,
        )
    )

    resume = (
        f"Réajustement proposé pour « {objectif.titre} » : "
        f"{len(proposed_tasks)} tâche(s) replanifiée(s) à partir du {ref_date.isoformat()}."
    )
    rec_id = str(uuid.uuid4())
    db.add(
        RecommandationIA(
            id_recommandation=rec_id,
            id_utilisateur=current_user.id_utilisateur,
            id_objectif=objectif.id_objectif,
            type_recommandation="reajustement",
            contenu=resume,
            date_generation=now,
            statut_recommandation="en_attente",
            contexte_analyse=json.dumps(
                {
                    "id_programme_proposition": prop_prog_id,
                    "taches_impactees": len(remaining),
                    "contraintes": payload.contraintes,
                },
                ensure_ascii=False,
            ),
            date_modification=now,
        )
    )
    db.commit()

    return AiReajustementProposeResponse(
        id_programme_proposition=prop_prog_id,
        id_recommandation=rec_id,
        id_objectif=objectif.id_objectif,
        numero_version_proposee=next_ver,
        statut="proposition",
        resume=resume,
        taches_impactees_count=len(remaining),
        nouvelles_taches=proposed_tasks,
    )


@router.post("/reajustements/apply", response_model=AiReajustementApplyResponse)
def apply_reajustement_server(
    payload: AiReajustementApplyRequest,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> AiReajustementApplyResponse:
    """
    Applique un réajustement validé par l'utilisateur (RM-04, RM-15).
    Archive l'ancien programme, active le nouveau, marque `remplacee` les tâches non clôturées.
    """
    objectif = db.scalar(
        select(Objectif).where(
            Objectif.id_objectif == payload.id_objectif,
            Objectif.id_utilisateur == current_user.id_utilisateur,
            Objectif.date_suppression.is_(None),
        )
    )
    if not objectif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Objectif introuvable.")

    ancien_prog = db.scalar(
        select(Programme).where(
            Programme.id_objectif == objectif.id_objectif,
            Programme.statut == "actif",
            Programme.date_suppression.is_(None),
        )
    )
    if not ancien_prog:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Aucun programme actif trouvé.",
        )

    now = utc_now()
    ancien_prog.statut = "archive"
    ancien_prog.date_modification = now

    if payload.id_programme_proposition:
        nouveau_prog = db.scalar(
            select(Programme).where(
                Programme.id_programme == payload.id_programme_proposition,
                Programme.id_objectif == objectif.id_objectif,
            )
        )
        if not nouveau_prog:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Proposition de programme introuvable.",
            )
        nouveau_prog.statut = "actif"
        nouveau_prog.valide_par_utilisateur = True
        nouveau_prog.date_validation = now
        nouveau_prog.date_modification = now
    else:
        max_ver = db.scalar(
            select(func.max(Programme.numero_version)).where(
                Programme.id_objectif == objectif.id_objectif
            )
        )
        nouveau_prog = Programme(
            id_programme=str(uuid.uuid4()),
            id_objectif=objectif.id_objectif,
            numero_version=int(max_ver or 0) + 1,
            origine="reajustement_ia",
            statut="actif",
            date_creation=now,
            date_validation=now,
            valide_par_utilisateur=True,
            date_modification=now,
        )
        db.add(nouveau_prog)

    remaining = _find_remaining_tasks_for_programme(
        db, current_user.id_utilisateur, objectif.id_objectif, ancien_prog.id_programme
    )
    for t in remaining:
        old_statut = t.statut
        t.statut = "remplacee"
        t.date_modification = now
        db.add(
            HistoriqueTache(
                id_historique=str(uuid.uuid4()),
                id_tache=t.id_tache,
                type_evenement="changement_statut",
                ancien_statut=old_statut,
                nouveau_statut="remplacee",
                date_modification=now,
                commentaire="RM-15: réajustement validé",
            )
        )

    created_ids: list[str] = []
    for nt in payload.nouvelles_taches:
        new_task_id = str(uuid.uuid4())
        db.add(
            Tache(
                id_tache=new_task_id,
                id_utilisateur=current_user.id_utilisateur,
                id_objectif=objectif.id_objectif,
                id_tache_origine=nt.id_tache_origine,
                titre=nt.titre.strip(),
                description=nt.description.strip(),
                date_prevue=nt.date_prevue,
                heure_debut=nt.heure_debut,
                duree_estimee=nt.duree_estimee,
                priorite=nt.priorite,
                statut="a_faire",
                origine="reajustement_ia",
                nb_reports=0,
                date_creation=now,
                date_modification=now,
            )
        )
        created_ids.append(new_task_id)

    if payload.id_recommandation:
        rec = db.scalar(
            select(RecommandationIA).where(
                RecommandationIA.id_recommandation == payload.id_recommandation,
                RecommandationIA.id_utilisateur == current_user.id_utilisateur,
            )
        )
        if rec:
            rec.statut_recommandation = "acceptee"
            rec.date_modification = now

    db.commit()
    return AiReajustementApplyResponse(
        ancien_programme_id=ancien_prog.id_programme,
        nouveau_programme_id=nouveau_prog.id_programme,
        nouveau_numero_version=nouveau_prog.numero_version,
        taches_remplacees=len(remaining),
        taches_creees=created_ids,
    )

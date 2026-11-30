from datetime import date, datetime, timezone
from pathlib import Path
import uuid

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.api.deps import get_current_user
from app.api.v1.ai import (
    analyze_and_create_recommendations,
    apply_reajustement_server,
    decide_recommendation,
    list_recommendations,
    propose_reajustement,
)
from app.api.v1.auth import register
from app.api.v1.objectifs import create_objectif
from app.api.v1.taches import create_tache
from app.db.models import Bilan, EvaluationBilan, Programme, Tache, Utilisateur
from app.db.session import Base
from app.schemas.api import (
    AiReajustementApplyRequest,
    AiReajustementProposeRequest,
    AiRecommendationDecisionRequest,
    ObjectifCreate,
    RegisterRequest,
    TacheCreate,
)


@pytest.fixture()
def db(tmp_path: Path):
    db_file = tmp_path / "test_phase4.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _create_user(db: Session, email: str) -> Utilisateur:
    tok = register(
        RegisterRequest(email=email, password="Password123!", nom="Test", prenom="User"),
        db=db,
    )
    return get_current_user(
        credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials=tok.access_token),
        db=db,
    )


def test_recommendations_analysis_limits_and_decision_rm14(db: Session) -> None:
    alice = _create_user(db, "rec-alice@example.com")
    bob = _create_user(db, "rec-bob@example.com")

    obj = create_objectif(
        ObjectifCreate(titre="Réussir l'examen", type_periode="mensuel"),
        db=db,
        current_user=alice,
    )
    # Tâche en retard avec 2 reports
    t_overdue = create_tache(
        TacheCreate(
            titre="Réviser chapitre 1",
            id_objectif=obj.id_objectif,
            date_prevue="2026-11-10",
            duree_estimee=90,
        ),
        db=db,
        current_user=alice,
    )
    t_row = db.get(Tache, t_overdue.id_tache)
    assert t_row is not None
    t_row.nb_reports = 2
    db.commit()

    recs = analyze_and_create_recommendations(db=db, current_user=alice)
    assert len(recs) >= 1
    # Moins de 3 évaluations en bilan -> limites_donnees explicite (3.9)
    assert recs[0].limites_donnees is not None
    assert recs[0].statut_recommandation == "en_attente"

    # Décision RM-14 par Alice
    accepted = decide_recommendation(
        recs[0].id_recommandation,
        AiRecommendationDecisionRequest(statut_recommandation="acceptee"),
        db=db,
        current_user=alice,
    )
    assert accepted.statut_recommandation == "acceptee"

    # Isolation RM-01 : Bob ne voit pas et ne décide pas sur les recos d'Alice
    assert list_recommendations(db=db, current_user=bob) == []
    with pytest.raises(HTTPException) as exc:
        decide_recommendation(
            recs[0].id_recommandation,
            AiRecommendationDecisionRequest(statut_recommandation="refusee"),
            db=db,
            current_user=bob,
        )
    assert exc.value.status_code == 404


def test_reajustement_propose_and_apply_rm04_rm15(db: Session) -> None:
    user = _create_user(db, "reaj@example.com")
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    obj = create_objectif(
        ObjectifCreate(titre="Projet Moncap", type_periode="mensuel"),
        db=db,
        current_user=user,
    )
    prog1 = Programme(
        id_programme=str(uuid.uuid4()),
        id_objectif=obj.id_objectif,
        numero_version=1,
        origine="manuelle",
        statut="actif",
        date_creation=now,
        date_validation=now,
        valide_par_utilisateur=True,
        date_modification=now,
    )
    db.add(prog1)
    db.commit()

    # Une tâche déjà terminée (doit rester intacte pour les stats/bilans passés)
    t_done = create_tache(
        TacheCreate(titre="Cadrage terminé", id_objectif=obj.id_objectif, date_prevue="2026-11-20"),
        db=db,
        current_user=user,
    )
    done_row = db.get(Tache, t_done.id_tache)
    assert done_row is not None
    done_row.statut = "terminee"

    bilan = Bilan(
        id_bilan=str(uuid.uuid4()),
        id_utilisateur=user.id_utilisateur,
        date_bilan=date(2026, 11, 20),
        statut_bilan="valide",
        date_modification=now,
    )
    db.add(bilan)
    db.flush()
    db.add(
        EvaluationBilan(
            id_evaluation=str(uuid.uuid4()),
            id_bilan=bilan.id_bilan,
            id_tache=t_done.id_tache,
            statut_evalue="terminee",
            date_evaluation=now,
            date_modification=now,
        )
    )

    # Une tâche encore à faire et souvent reportée
    t_pending = create_tache(
        TacheCreate(
            titre="Tâche bloquée",
            id_objectif=obj.id_objectif,
            date_prevue="2026-11-22",
            duree_estimee=90,
        ),
        db=db,
        current_user=user,
    )
    pending_row = db.get(Tache, t_pending.id_tache)
    assert pending_row is not None
    pending_row.nb_reports = 3
    db.commit()

    # 1. Proposition (RM-04 : ne modifie rien encore)
    prop = propose_reajustement(
        AiReajustementProposeRequest(
            id_objectif=obj.id_objectif,
            date_reference=date(2026, 11, 26),
            disponibilite_hebdo_heures=4.0,
        ),
        db=db,
        current_user=user,
    )
    assert prop.statut == "proposition"
    assert prop.taches_impactees_count == 1
    assert prop.nouvelles_taches[0].duree_estimee == 45  # allégée car nb_reports >= 2
    db.refresh(prog1)
    assert prog1.statut == "actif"

    # 2. Application après validation utilisateur (RM-15)
    applied = apply_reajustement_server(
        AiReajustementApplyRequest(
            id_objectif=obj.id_objectif,
            id_programme_proposition=prop.id_programme_proposition,
            id_recommandation=prop.id_recommandation,
            nouvelles_taches=prop.nouvelles_taches,
        ),
        db=db,
        current_user=user,
    )
    assert applied.ancien_programme_id == prog1.id_programme
    assert applied.nouveau_numero_version == 2
    assert applied.taches_remplacees == 1
    assert len(applied.taches_creees) == 1

    db.refresh(prog1)
    db.refresh(done_row)
    db.refresh(pending_row)
    assert prog1.statut == "archive"
    assert done_row.statut == "terminee"  # historique préservé
    assert pending_row.statut == "remplacee"  # tâche future remplacée

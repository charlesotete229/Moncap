from datetime import datetime, timedelta, timezone
from pathlib import Path
import uuid

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.api.deps import get_current_user
from app.api.v1.auth import login, me, register
from app.api.v1.objectifs import create_objectif, delete_objectif, list_objectifs, update_objectif
from app.api.v1.sync import sync_pull, sync_push
from app.api.v1.taches import create_tache, list_taches, report_tache
from app.db.models import HistoriqueTache, Utilisateur
from app.db.session import Base
from app.main import app
from app.schemas.api import (
    LoginRequest,
    ObjectifCreate,
    ObjectifUpdate,
    RegisterRequest,
    SyncOperationIn,
    SyncPushRequest,
    TacheCreate,
    TacheReportRequest,
)


@pytest.fixture()
def db(tmp_path: Path):
    db_file = tmp_path / "test_api.db"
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


def _auth_user(db: Session, email: str) -> tuple[Utilisateur, str]:
    tok = register(
        RegisterRequest(email=email, password="Password123!", nom="Test", prenom="User"),
        db=db,
    )
    creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials=tok.access_token)
    user = get_current_user(credentials=creds, db=db)
    return user, tok.access_token


def test_openapi_schema_exposes_phase2_routes() -> None:
    schema = app.openapi()
    paths = schema["paths"]
    assert "/health" in paths
    assert "/api/v1/auth/register" in paths
    assert "/api/v1/auth/login" in paths
    assert "/api/v1/objectifs" in paths
    assert "/api/v1/taches" in paths
    assert "/api/v1/taches/{tache_id}/report" in paths
    assert "/api/v1/sync/push" in paths
    assert "/api/v1/sync/pull" in paths


def test_auth_login_and_rm01_isolation(db: Session) -> None:
    alice, _ = _auth_user(db, "alice@example.com")
    bob, _ = _auth_user(db, "bob@example.com")

    # Login valide + invalide
    logged = login(LoginRequest(email="alice@example.com", password="Password123!"), db=db)
    assert logged.user.id_utilisateur == alice.id_utilisateur
    assert me(current_user=alice).email == "alice@example.com"

    with pytest.raises(HTTPException) as bad_login:
        login(LoginRequest(email="alice@example.com", password="WrongPassword"), db=db)
    assert bad_login.value.status_code == 401

    # Alice crée un objectif et une tâche
    obj = create_objectif(
        ObjectifCreate(titre="Objectif Alice", type_periode="mensuel"),
        db=db,
        current_user=alice,
    )
    tache = create_tache(
        TacheCreate(
            titre="Tâche Alice",
            id_objectif=obj.id_objectif,
            date_prevue="2026-11-26",
        ),
        db=db,
        current_user=alice,
    )

    # Bob ne voit ni l'objectif ni la tâche d'Alice et ne peut pas les modifier (RM-01 / RM-19)
    assert list_objectifs(db=db, current_user=bob) == []
    assert list_taches(date_prevue=None, db=db, current_user=bob) == []

    with pytest.raises(HTTPException) as exc_obj:
        update_objectif(obj.id_objectif, ObjectifUpdate(titre="Piratage"), db=db, current_user=bob)
    assert exc_obj.value.status_code == 404

    with pytest.raises(HTTPException) as exc_rep:
        report_tache(
            tache.id_tache,
            TacheReportRequest(nouvelle_date_prevue="2026-11-28"),
            db=db,
            current_user=bob,
        )
    assert exc_rep.value.status_code == 404

    # Alice reporte sa tâche (RM-10)
    rep = report_tache(
        tache.id_tache,
        TacheReportRequest(nouvelle_date_prevue="2026-11-27", commentaire="Décalée"),
        db=db,
        current_user=alice,
    )
    assert rep.nb_reports == 1
    assert str(rep.date_prevue) == "2026-11-27"
    hist_rows = db.query(HistoriqueTache).filter_by(id_tache=tache.id_tache).all()
    assert any(h.type_evenement == "report" for h in hist_rows)

    # Soft-delete objectif par Alice
    delete_objectif(obj.id_objectif, db=db, current_user=alice)
    assert list_objectifs(db=db, current_user=alice) == []


def test_sync_push_idempotency_conflict_detection_and_pull(db: Session) -> None:
    user, _ = _auth_user(db, "sync@example.com")
    obj_id = str(uuid.uuid4())
    op_create = str(uuid.uuid4())
    now_dt = datetime.now(timezone.utc)

    # 1. Push création hors ligne
    push1 = sync_push(
        SyncPushRequest(
            operations=[
                SyncOperationIn(
                    id_operation=op_create,
                    type_entite="objectif",
                    id_entite=obj_id,
                    type_action="creation",
                    date_operation=now_dt,
                    payload={"titre": "Sync Offline", "type_periode": "hebdomadaire"},
                )
            ]
        ),
        db=db,
        current_user=user,
    )
    assert push1.applied_ids == [op_create]
    assert push1.conflicts == []

    # 2. Rejeu du même id_operation -> ignoré par idempotence
    push_dup = sync_push(
        SyncPushRequest(
            operations=[
                SyncOperationIn(
                    id_operation=op_create,
                    type_entite="objectif",
                    id_entite=obj_id,
                    type_action="creation",
                    date_operation=now_dt,
                    payload={"titre": "Sync Offline", "type_periode": "hebdomadaire"},
                )
            ]
        ),
        db=db,
        current_user=user,
    )
    assert push_dup.skipped_idempotent_ids == [op_create]

    # 3. Modification avec base_date_modification obsolète -> conflit RM-18 détecté
    stale_base = now_dt - timedelta(hours=1)
    op_conflict = str(uuid.uuid4())
    push_conflict = sync_push(
        SyncPushRequest(
            operations=[
                SyncOperationIn(
                    id_operation=op_conflict,
                    type_entite="objectif",
                    id_entite=obj_id,
                    type_action="modification",
                    date_operation=now_dt,
                    base_date_modification=stale_base,
                    payload={"titre": "Écrasement concurrent"},
                )
            ]
        ),
        db=db,
        current_user=user,
    )
    assert len(push_conflict.conflicts) == 1

    # 4. Pull récupère l'état serveur intact avec payload complet
    pull = sync_pull(since=None, db=db, current_user=user)
    assert len(pull.objectifs) == 1
    assert pull.objectifs[0]["titre"] == "Sync Offline"
    assert pull.objectifs[0]["type_periode"] == "hebdomadaire"
    assert pull.preference is not None

    # 5. Push programme + étape + bilan puis pull
    prog_id = str(uuid.uuid4())
    etape_id = str(uuid.uuid4())
    bilan_id = str(uuid.uuid4())
    push_ext = sync_push(
        SyncPushRequest(
            operations=[
                SyncOperationIn(
                    id_operation=str(uuid.uuid4()),
                    type_entite="programme",
                    id_entite=prog_id,
                    type_action="creation",
                    date_operation=now_dt,
                    payload={"id_objectif": obj_id, "numero_version": 1, "statut": "actif"},
                ),
                SyncOperationIn(
                    id_operation=str(uuid.uuid4()),
                    type_entite="etape",
                    id_entite=etape_id,
                    type_action="creation",
                    date_operation=now_dt,
                    payload={"id_programme": prog_id, "titre": "Étape 1", "ordre": 1},
                ),
                SyncOperationIn(
                    id_operation=str(uuid.uuid4()),
                    type_entite="bilan",
                    id_entite=bilan_id,
                    type_action="creation",
                    date_operation=now_dt,
                    payload={"date_bilan": "2026-11-26", "statut_bilan": "valide"},
                ),
            ]
        ),
        db=db,
        current_user=user,
    )
    assert len(push_ext.applied_ids) == 3
    pull2 = sync_pull(since=None, db=db, current_user=user)
    assert len(pull2.programmes) == 1
    assert len(pull2.etapes) == 1
    assert len(pull2.bilans) == 1

from pathlib import Path

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.api.deps import get_current_user
from app.api.v1.ai import (
    chat_with_assistant,
    generate_programme_proposition,
    list_conversation_messages,
    list_conversations,
)
from app.api.v1.auth import register
from app.api.v1.objectifs import create_objectif
from app.api.v1.taches import create_tache
from app.db.models import Etape, Programme, Utilisateur
from app.db.session import Base
from app.schemas.api import (
    AiChatRequest,
    AiProgrammeGenerateRequest,
    ObjectifCreate,
    RegisterRequest,
    TacheCreate,
)


@pytest.fixture()
def db(tmp_path: Path):
    db_file = tmp_path / "test_ai.db"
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


def test_ai_generate_asks_clarification_then_creates_proposition_rm04(db: Session) -> None:
    alice = _create_user(db, "ai-alice@example.com")
    bob = _create_user(db, "ai-bob@example.com")

    obj = create_objectif(
        ObjectifCreate(titre="Apprendre Python", type_periode="mensuel"),
        db=db,
        current_user=alice,
    )

    # Programme actif déjà présent
    existing_active = Programme(
        id_programme="prog-actif-existant",
        id_objectif=obj.id_objectif,
        numero_version=1,
        origine="manuelle",
        statut="actif",
        date_creation=obj.date_creation,
        date_validation=obj.date_creation,
        valide_par_utilisateur=True,
        date_modification=obj.date_creation,
    )
    db.add(existing_active)
    db.commit()

    # 1. Demande vague -> demande de précisions (3.3)
    clarif = generate_programme_proposition(
        AiProgrammeGenerateRequest(
            id_objectif=obj.id_objectif,
            description_objectif="Python",
        ),
        db=db,
        current_user=alice,
    )
    assert clarif.needs_clarification is True
    assert len(clarif.questions) >= 2
    assert clarif.id_programme is None

    # 2. Demande complète -> crée un programme en statut 'proposition' sans toucher à l'actif (RM-04)
    gen = generate_programme_proposition(
        AiProgrammeGenerateRequest(
            id_objectif=obj.id_objectif,
            description_objectif="Maîtriser FastAPI et SQLAlchemy pour un projet mobile",
            niveau="intermédiaire",
            disponibilite_hebdo_heures=6.0,
        ),
        db=db,
        current_user=alice,
    )
    assert gen.needs_clarification is False
    assert gen.statut == "proposition"
    assert gen.origine == "generation_ia"
    assert len(gen.etapes) == 3

    saved_prop = db.get(Programme, gen.id_programme)
    assert saved_prop is not None
    assert saved_prop.statut == "proposition"
    assert saved_prop.valide_par_utilisateur is False

    # L'ancien programme actif reste actif tant que l'utilisateur n'a pas validé
    db.refresh(existing_active)
    assert existing_active.statut == "actif"

    saved_etapes = db.scalars(select(Etape).where(Etape.id_programme == gen.id_programme)).all()
    assert len(saved_etapes) == 3

    # 3. Isolation RM-01 : Bob ne peut pas générer pour l'objectif d'Alice
    with pytest.raises(HTTPException) as exc:
        generate_programme_proposition(
            AiProgrammeGenerateRequest(
                id_objectif=obj.id_objectif,
                description_objectif="Pirater l'objectif d'Alice",
                niveau="avancé",
                disponibilite_hebdo_heures=5.0,
            ),
            db=db,
            current_user=bob,
        )
    assert exc.value.status_code == 404


def test_ai_chat_uses_only_user_context_rm20(db: Session) -> None:
    alice = _create_user(db, "chat-alice@example.com")
    bob = _create_user(db, "chat-bob@example.com")

    create_tache(
        TacheCreate(titre="Tâche secrète de Bob", priorite="critique"),
        db=db,
        current_user=bob,
    )
    create_tache(
        TacheCreate(titre="Réviser le module SQLite", priorite="haute"),
        db=db,
        current_user=alice,
    )

    chat_res = chat_with_assistant(
        AiChatRequest(message="Quelles sont mes priorités aujourd'hui ?"),
        db=db,
        current_user=alice,
    )
    assert "Réviser le module SQLite" in chat_res.reponse
    assert "Bob" not in chat_res.reponse

    convs = list_conversations(db=db, current_user=alice)
    assert len(convs) == 1
    msgs = list_conversation_messages(convs[0].id_conversation, db=db, current_user=alice)
    assert len(msgs) == 2

    # Bob n'a pas accès à la conversation d'Alice
    with pytest.raises(HTTPException) as exc:
        list_conversation_messages(convs[0].id_conversation, db=db, current_user=bob)
    assert exc.value.status_code == 404

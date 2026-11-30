
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.security import create_access_token, hash_password, verify_password
from app.db.models import Preference, Utilisateur
from app.db.session import get_db, utc_now
from app.schemas.api import LoginRequest, RegisterRequest, TokenResponse, UserPublic

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _to_user_public(user: Utilisateur) -> UserPublic:
    return UserPublic(
        id_utilisateur=user.id_utilisateur,
        nom=user.nom,
        prenom=user.prenom,
        email=user.email,
        mode_compte=user.mode_compte,
        statut_compte=user.statut_compte,
    )


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:

    # Vérifier si l'adresse e-mail existe déjà
    existing = db.scalar(
        select(Utilisateur).where(
            Utilisateur.email == payload.email.lower()
        )
    )

    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Un compte existe déjà avec cet email.",
        )

    now = utc_now()

    # Générer un identifiant utilisateur
    user_id = payload.local_user_id

    # Ne pas utiliser une valeur vide ou le texte fictif de Swagger
    if not user_id or user_id.strip().lower() == "string":
        user_id = str(uuid.uuid4())

    # Vérifier que cet identifiant n'existe pas déjà
    if db.get(Utilisateur, user_id):
        user_id = str(uuid.uuid4())

    print("DEBUG - Identifiant utilisateur :", repr(user_id))

    # Créer l'utilisateur
    user = Utilisateur(
        id_utilisateur=user_id,
        nom=payload.nom.strip(),
        prenom=payload.prenom.strip(),
        email=payload.email.lower(),
        mot_de_passe_hash=hash_password(payload.password),
        mode_compte="distant",
        statut_compte="actif",
        date_creation=now,
        date_modification=now,
    )

    try:
        # Ajouter et enregistrer d'abord l'utilisateur
        db.add(user)
        db.flush()

        print(
            "DEBUG - Utilisateur inséré :",
            repr(user.id_utilisateur),
        )

        # Créer les préférences associées à cet utilisateur
        pref = Preference(
            id_preference=str(uuid.uuid4()),
            id_utilisateur=user_id,
            date_modification=now,
        )

        db.add(pref)

        print(
            "DEBUG - Préférence associée à :",
            repr(pref.id_utilisateur),
        )

        # Valider les deux insertions
        db.commit()
        db.refresh(user)

    except Exception:
        db.rollback()
        raise

    # Générer le jeton d'authentification
    token = create_access_token(user.id_utilisateur)

    return TokenResponse(
        access_token=token,
        user=_to_user_public(user),
    )


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
) -> TokenResponse:

    user = db.scalar(
        select(Utilisateur).where(
            Utilisateur.email == payload.email.lower()
        )
    )

    if (
        not user
        or not user.mot_de_passe_hash
        or user.date_suppression is not None
        or not verify_password(
            payload.password,
            user.mot_de_passe_hash,
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email ou mot de passe incorrect.",
        )

    token = create_access_token(user.id_utilisateur)

    return TokenResponse(
        access_token=token,
        user=_to_user_public(user),
    )


@router.get("/me", response_model=UserPublic)
def me(
    current_user: Utilisateur = Depends(get_current_user),
) -> UserPublic:
    return _to_user_public(current_user)

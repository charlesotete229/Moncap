import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import Objectif, Utilisateur
from app.db.session import get_db, utc_now
from app.schemas.api import ObjectifCreate, ObjectifOut, ObjectifUpdate

router = APIRouter(prefix="/api/v1/objectifs", tags=["objectifs"])


def _to_out(obj: Objectif) -> ObjectifOut:
    return ObjectifOut(
        id_objectif=obj.id_objectif,
        id_utilisateur=obj.id_utilisateur,
        titre=obj.titre,
        description=obj.description,
        categorie=obj.categorie,
        type_periode=obj.type_periode,
        date_debut=obj.date_debut,
        date_echeance=obj.date_echeance,
        priorite=obj.priorite,
        resultat_attendu=obj.resultat_attendu,
        mode_progression=obj.mode_progression,
        progression_pourcent=float(obj.progression_pourcent),
        statut=obj.statut,
        date_creation=obj.date_creation,
        date_modification=obj.date_modification,
    )


@router.get("", response_model=list[ObjectifOut])
def list_objectifs(
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> list[ObjectifOut]:
    rows = db.scalars(
        select(Objectif)
        .where(
            Objectif.id_utilisateur == current_user.id_utilisateur,
            Objectif.date_suppression.is_(None),
        )
        .order_by(Objectif.date_creation.desc())
    ).all()
    return [_to_out(r) for r in rows]


@router.post("", response_model=ObjectifOut, status_code=status.HTTP_201_CREATED)
def create_objectif(
    payload: ObjectifCreate,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> ObjectifOut:
    if payload.date_debut and payload.date_echeance and payload.date_echeance < payload.date_debut:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La date d'échéance ne peut pas précéder la date de début.",
        )

    now = utc_now()
    obj = Objectif(
        id_objectif=payload.id_objectif or str(uuid.uuid4()),
        id_utilisateur=current_user.id_utilisateur,
        titre=payload.titre.strip(),
        description=payload.description.strip(),
        categorie=payload.categorie.strip() or "personnel",
        type_periode=payload.type_periode,
        date_debut=payload.date_debut,
        date_echeance=payload.date_echeance,
        priorite=payload.priorite,
        resultat_attendu=payload.resultat_attendu.strip(),
        mode_progression=payload.mode_progression,
        progression_pourcent=0.0,
        statut="actif",
        date_creation=now,
        date_modification=now,
    )
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return _to_out(obj)


@router.patch("/{objectif_id}", response_model=ObjectifOut)
def update_objectif(
    objectif_id: str,
    payload: ObjectifUpdate,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> ObjectifOut:
    obj = db.scalar(
        select(Objectif).where(
            Objectif.id_objectif == objectif_id,
            Objectif.id_utilisateur == current_user.id_utilisateur,
            Objectif.date_suppression.is_(None),
        )
    )
    if not obj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Objectif introuvable.")

    data = payload.model_dump(exclude_unset=True)
    next_debut = data.get("date_debut", obj.date_debut)
    next_echeance = data.get("date_echeance", obj.date_echeance)
    if next_debut and next_echeance and next_echeance < next_debut:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La date d'échéance ne peut pas précéder la date de début.",
        )

    for key, value in data.items():
        setattr(obj, key, value.strip() if isinstance(value, str) else value)
    obj.date_modification = utc_now()
    db.commit()
    db.refresh(obj)
    return _to_out(obj)


@router.delete("/{objectif_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_objectif(
    objectif_id: str,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> None:
    obj = db.scalar(
        select(Objectif).where(
            Objectif.id_objectif == objectif_id,
            Objectif.id_utilisateur == current_user.id_utilisateur,
            Objectif.date_suppression.is_(None),
        )
    )
    if not obj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Objectif introuvable.")

    now = utc_now()
    obj.date_suppression = now
    obj.date_modification = now
    db.commit()

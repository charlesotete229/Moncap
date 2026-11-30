import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import Etape, HistoriqueTache, Objectif, Programme, Tache, Utilisateur
from app.db.session import get_db, utc_now
from app.schemas.api import TacheCreate, TacheOut, TacheReportRequest, TacheUpdate

router = APIRouter(prefix="/api/v1/taches", tags=["taches"])


def _to_out(t: Tache) -> TacheOut:
    return TacheOut(
        id_tache=t.id_tache,
        id_utilisateur=t.id_utilisateur,
        id_etape=t.id_etape,
        id_objectif=t.id_objectif,
        titre=t.titre,
        description=t.description,
        date_prevue=t.date_prevue,
        heure_debut=t.heure_debut,
        duree_estimee=t.duree_estimee,
        priorite=t.priorite,
        statut=t.statut,
        origine=t.origine,
        nb_reports=t.nb_reports,
        date_creation=t.date_creation,
        date_modification=t.date_modification,
    )


@router.get("", response_model=list[TacheOut])
def list_taches(
    date_prevue: date | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> list[TacheOut]:
    stmt = select(Tache).where(
        Tache.id_utilisateur == current_user.id_utilisateur,
        Tache.date_suppression.is_(None),
        Tache.statut != "remplacee",
    )
    if date_prevue is not None:
        stmt = stmt.where(Tache.date_prevue == date_prevue)
    rows = db.scalars(stmt.order_by(Tache.date_prevue.asc(), Tache.heure_debut.asc())).all()
    return [_to_out(r) for r in rows]


@router.post("", response_model=TacheOut, status_code=status.HTTP_201_CREATED)
def create_tache(
    payload: TacheCreate,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> TacheOut:
    resolved_objectif_id = payload.id_objectif

    if payload.id_etape:
        row = db.execute(
            select(Programme.id_objectif)
            .join(Etape, Etape.id_programme == Programme.id_programme)
            .join(Objectif, Objectif.id_objectif == Programme.id_objectif)
            .where(
                Etape.id_etape == payload.id_etape,
                Objectif.id_utilisateur == current_user.id_utilisateur,
            )
        ).first()
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Étape introuvable.")
        if resolved_objectif_id and resolved_objectif_id != row[0]:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="RM-06: id_objectif incohérent avec id_etape.",
            )
        resolved_objectif_id = row[0]
    elif resolved_objectif_id:
        obj = db.scalar(
            select(Objectif).where(
                Objectif.id_objectif == resolved_objectif_id,
                Objectif.id_utilisateur == current_user.id_utilisateur,
                Objectif.date_suppression.is_(None),
            )
        )
        if not obj:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Objectif introuvable.")

    now = utc_now()
    tache = Tache(
        id_tache=payload.id_tache or str(uuid.uuid4()),
        id_utilisateur=current_user.id_utilisateur,
        id_etape=payload.id_etape,
        id_objectif=resolved_objectif_id,
        titre=payload.titre.strip(),
        description=payload.description.strip(),
        date_prevue=payload.date_prevue,
        heure_debut=payload.heure_debut,
        duree_estimee=payload.duree_estimee,
        priorite=payload.priorite,
        statut="a_faire",
        origine=payload.origine,
        nb_reports=0,
        date_creation=now,
        date_modification=now,
    )
    db.add(tache)
    db.add(
        HistoriqueTache(
            id_historique=str(uuid.uuid4()),
            id_tache=tache.id_tache,
            type_evenement="changement_statut",
            ancien_statut=None,
            nouveau_statut="a_faire",
            ancienne_date_prevue=None,
            nouvelle_date_prevue=tache.date_prevue,
            ancienne_heure_debut=None,
            nouvelle_heure_debut=tache.heure_debut,
            date_modification=now,
            commentaire="Création de la tâche",
        )
    )
    db.commit()
    db.refresh(tache)
    return _to_out(tache)


@router.patch("/{tache_id}", response_model=TacheOut)
def update_tache(
    tache_id: str,
    payload: TacheUpdate,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> TacheOut:
    tache = db.scalar(
        select(Tache).where(
            Tache.id_tache == tache_id,
            Tache.id_utilisateur == current_user.id_utilisateur,
            Tache.date_suppression.is_(None),
        )
    )
    if not tache:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tâche introuvable.")

    old_statut = tache.statut
    data = payload.model_dump(exclude_unset=True)
    for key, value in data.items():
        setattr(tache, key, value.strip() if isinstance(value, str) else value)
    now = utc_now()
    tache.date_modification = now

    if "statut" in data and data["statut"] != old_statut:
        db.add(
            HistoriqueTache(
                id_historique=str(uuid.uuid4()),
                id_tache=tache.id_tache,
                type_evenement="changement_statut",
                ancien_statut=old_statut,
                nouveau_statut=tache.statut,
                ancienne_date_prevue=tache.date_prevue,
                nouvelle_date_prevue=tache.date_prevue,
                date_modification=now,
                commentaire="",
            )
        )

    db.commit()
    db.refresh(tache)
    return _to_out(tache)


@router.post("/{tache_id}/report", response_model=TacheOut)
def report_tache(
    tache_id: str,
    payload: TacheReportRequest,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> TacheOut:
    """RM-10 : reporte une tâche tout en conservant sa trace dans l'historique."""
    tache = db.scalar(
        select(Tache).where(
            Tache.id_tache == tache_id,
            Tache.id_utilisateur == current_user.id_utilisateur,
            Tache.date_suppression.is_(None),
        )
    )
    if not tache:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tâche introuvable.")

    now = utc_now()
    old_date = tache.date_prevue
    old_time = tache.heure_debut
    old_statut = tache.statut
    next_time = payload.nouvelle_heure_debut if payload.nouvelle_heure_debut is not None else old_time

    tache.date_prevue = payload.nouvelle_date_prevue
    tache.heure_debut = next_time
    tache.statut = "a_faire"
    tache.nb_reports += 1
    tache.date_modification = now

    db.add(
        HistoriqueTache(
            id_historique=str(uuid.uuid4()),
            id_tache=tache.id_tache,
            type_evenement="report",
            ancien_statut=old_statut,
            nouveau_statut="a_faire",
            ancienne_date_prevue=old_date,
            nouvelle_date_prevue=payload.nouvelle_date_prevue,
            ancienne_heure_debut=old_time,
            nouvelle_heure_debut=next_time,
            date_modification=now,
            commentaire=payload.commentaire.strip(),
        )
    )
    db.commit()
    db.refresh(tache)
    return _to_out(tache)


@router.delete("/{tache_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_tache(
    tache_id: str,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> None:
    tache = db.scalar(
        select(Tache).where(
            Tache.id_tache == tache_id,
            Tache.id_utilisateur == current_user.id_utilisateur,
            Tache.date_suppression.is_(None),
        )
    )
    if not tache:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tâche introuvable.")

    now = utc_now()
    tache.date_suppression = now
    tache.date_modification = now
    db.commit()

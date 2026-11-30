from datetime import date, datetime, time
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import (
    Bilan,
    Etape,
    Objectif,
    Preference,
    Programme,
    SynchronisationLog,
    Tache,
    Utilisateur,
)
from app.db.session import get_db, utc_now
from app.schemas.api import (
    SyncConflictOut,
    SyncOperationIn,
    SyncPullResponse,
    SyncPushRequest,
    SyncPushResponse,
)

router = APIRouter(prefix="/api/v1/sync", tags=["sync"])


def _parse_date(val: Any) -> date | None:
    if val is None or isinstance(val, date):
        return val
    return date.fromisoformat(str(val)[:10])


def _parse_time(val: Any) -> time | None:
    if val is None or isinstance(val, time):
        return val
    return time.fromisoformat(str(val))


def _parse_dt(val: Any) -> datetime | None:
    if val is None or isinstance(val, datetime):
        return val.replace(tzinfo=None) if isinstance(val, datetime) else None
    return datetime.fromisoformat(str(val).replace("Z", "+00:00")).replace(tzinfo=None)


def _has_concurrent_server_change(
    server_modified_at: datetime, base_client_at: datetime | None
) -> bool:
    if base_client_at is None:
        return True
    return server_modified_at > base_client_at


def _apply_utilisateur_op(
    db: Session, user_id: str, op: SyncOperationIn, now: datetime
) -> SyncConflictOut | None:
    user = db.get(Utilisateur, user_id)
    if not user or op.id_entite != user_id:
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="RM-01: modification de profil non autorisée.",
            server_date_modification=now,
        )
    if "nom" in op.payload:
        user.nom = str(op.payload["nom"]).strip()
    if "prenom" in op.payload:
        user.prenom = str(op.payload["prenom"]).strip()
    user.date_modification = now
    return None


def _apply_preference_op(
    db: Session, user_id: str, op: SyncOperationIn, now: datetime
) -> SyncConflictOut | None:
    pref = db.scalar(select(Preference).where(Preference.id_utilisateur == user_id))
    if not pref:
        pref = Preference(
            id_preference=op.id_entite,
            id_utilisateur=user_id,
            date_modification=now,
        )
        db.add(pref)

    for field in ("theme", "premier_jour_semaine", "format_heure", "heure_bilan"):
        if field in op.payload:
            setattr(pref, field, str(op.payload[field]))
    if "delai_verrouillage" in op.payload:
        pref.delai_verrouillage = int(op.payload["delai_verrouillage"])
    for bool_field in (
        "ia_active",
        "notif_taches_actives",
        "notif_bilan_active",
        "notif_alertes_actives",
        "masquer_contenu_notif",
    ):
        if bool_field in op.payload:
            setattr(pref, bool_field, bool(op.payload[bool_field]))
    pref.date_modification = now
    return None


def _apply_objectif_op(
    db: Session, user_id: str, op: SyncOperationIn, now: datetime
) -> SyncConflictOut | None:
    existing = db.get(Objectif, op.id_entite)
    if existing and existing.id_utilisateur != user_id:
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="RM-01: ressource appartenant à un autre utilisateur.",
            server_date_modification=existing.date_modification,
        )

    if op.type_action == "creation":
        if existing:
            base_dt = _parse_dt(op.base_date_modification)
            if _has_concurrent_server_change(existing.date_modification, base_dt):
                return SyncConflictOut(
                    id_operation=op.id_operation,
                    type_entite=op.type_entite,
                    id_entite=op.id_entite,
                    raison="Conflit de création : l'objectif existe déjà côté serveur.",
                    server_date_modification=existing.date_modification,
                )
            return None

        p = op.payload
        obj = Objectif(
            id_objectif=op.id_entite,
            id_utilisateur=user_id,
            titre=str(p.get("titre", "Objectif")).strip() or "Objectif",
            description=str(p.get("description", "")),
            categorie=str(p.get("categorie", "personnel")),
            type_periode=str(p.get("type_periode", "mensuel")),
            date_debut=_parse_date(p.get("date_debut")),
            date_echeance=_parse_date(p.get("date_echeance")),
            priorite=str(p.get("priorite", "moyenne")),
            resultat_attendu=str(p.get("resultat_attendu", "")),
            mode_progression=str(p.get("mode_progression", "etapes")),
            progression_pourcent=float(p.get("progression_pourcent", 0.0)),
            statut=str(p.get("statut", "actif")),
            date_creation=_parse_dt(p.get("date_creation")) or op.date_operation.replace(tzinfo=None),
            date_modification=now,
        )
        db.add(obj)
        return None

    if not existing:
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="Objectif inexistant côté serveur.",
            server_date_modification=now,
        )

    base_dt = _parse_dt(op.base_date_modification)
    if _has_concurrent_server_change(existing.date_modification, base_dt):
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="Modification concurrente détectée (RM-18).",
            server_date_modification=existing.date_modification,
        )

    if op.type_action == "suppression":
        existing.date_suppression = now
        existing.date_modification = now
        return None

    for field in (
        "titre",
        "description",
        "categorie",
        "type_periode",
        "priorite",
        "resultat_attendu",
        "mode_progression",
        "progression_pourcent",
        "statut",
    ):
        if field in op.payload:
            setattr(existing, field, op.payload[field])
    if "date_debut" in op.payload:
        existing.date_debut = _parse_date(op.payload["date_debut"])
    if "date_echeance" in op.payload:
        existing.date_echeance = _parse_date(op.payload["date_echeance"])
    existing.date_modification = now
    return None


def _apply_programme_op(
    db: Session, user_id: str, op: SyncOperationIn, now: datetime
) -> SyncConflictOut | None:
    existing = db.get(Programme, op.id_entite)
    p = op.payload
    obj_id = existing.id_objectif if existing else str(p.get("id_objectif", ""))
    obj = db.get(Objectif, obj_id) if obj_id else None
    if not obj or obj.id_utilisateur != user_id:
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="RM-01: objectif parent introuvable ou non autorisé.",
            server_date_modification=now,
        )

    if op.type_action == "creation":
        if existing:
            return None
        prog = Programme(
            id_programme=op.id_entite,
            id_objectif=obj_id,
            numero_version=int(p.get("numero_version", 1)),
            origine=str(p.get("origine", "manuelle")),
            statut=str(p.get("statut", "actif")),
            date_creation=_parse_dt(p.get("date_creation")) or now,
            date_validation=_parse_dt(p.get("date_validation")),
            valide_par_utilisateur=bool(p.get("valide_par_utilisateur", False)),
            date_modification=now,
        )
        db.add(prog)
        return None

    if not existing:
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="Programme inexistant côté serveur.",
            server_date_modification=now,
        )

    if op.type_action == "suppression":
        existing.date_suppression = now
        existing.date_modification = now
        return None

    for field in ("statut", "origine", "numero_version"):
        if field in p:
            setattr(existing, field, p[field])
    if "valide_par_utilisateur" in p:
        existing.valide_par_utilisateur = bool(p["valide_par_utilisateur"])
    if "date_validation" in p:
        existing.date_validation = _parse_dt(p["date_validation"])
    existing.date_modification = now
    return None


def _apply_etape_op(
    db: Session, user_id: str, op: SyncOperationIn, now: datetime
) -> SyncConflictOut | None:
    existing = db.get(Etape, op.id_entite)
    p = op.payload
    prog_id = existing.id_programme if existing else str(p.get("id_programme", ""))
    prog = db.get(Programme, prog_id) if prog_id else None
    obj = db.get(Objectif, prog.id_objectif) if prog else None
    if not obj or obj.id_utilisateur != user_id:
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="RM-01: programme parent introuvable ou non autorisé.",
            server_date_modification=now,
        )

    if op.type_action == "creation":
        if existing:
            return None
        db.add(
            Etape(
                id_etape=op.id_entite,
                id_programme=prog_id,
                titre=str(p.get("titre", "Étape")).strip() or "Étape",
                description=str(p.get("description", "")),
                ordre=int(p.get("ordre", 1)),
                date_debut_prevue=_parse_date(p.get("date_debut_prevue")),
                date_fin_prevue=_parse_date(p.get("date_fin_prevue")),
                statut=str(p.get("statut", "a_faire")),
                date_modification=now,
            )
        )
        return None

    if not existing:
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="Étape inexistante côté serveur.",
            server_date_modification=now,
        )

    if op.type_action == "suppression":
        existing.date_suppression = now
        existing.date_modification = now
        return None

    for field in ("titre", "description", "ordre", "statut"):
        if field in p:
            setattr(existing, field, p[field])
    existing.date_modification = now
    return None


def _apply_tache_op(
    db: Session, user_id: str, op: SyncOperationIn, now: datetime
) -> SyncConflictOut | None:
    existing = db.get(Tache, op.id_entite)
    if existing and existing.id_utilisateur != user_id:
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="RM-01: ressource appartenant à un autre utilisateur.",
            server_date_modification=existing.date_modification,
        )

    if op.type_action == "creation":
        if existing:
            return None
        p = op.payload
        tache = Tache(
            id_tache=op.id_entite,
            id_utilisateur=user_id,
            id_etape=p.get("id_etape"),
            id_objectif=p.get("id_objectif"),
            id_tache_origine=p.get("id_tache_origine"),
            titre=str(p.get("titre", "Tâche")).strip() or "Tâche",
            description=str(p.get("description", "")),
            date_prevue=_parse_date(p.get("date_prevue")),
            heure_debut=_parse_time(p.get("heure_debut")),
            duree_estimee=p.get("duree_estimee"),
            priorite=str(p.get("priorite", "moyenne")),
            statut=str(p.get("statut", "a_faire")),
            origine=str(p.get("origine", "manuelle")),
            nb_reports=int(p.get("nb_reports", 0)),
            date_creation=_parse_dt(p.get("date_creation")) or op.date_operation.replace(tzinfo=None),
            date_modification=now,
        )
        db.add(tache)
        return None

    if not existing:
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="Tâche inexistante côté serveur.",
            server_date_modification=now,
        )

    base_dt = _parse_dt(op.base_date_modification)
    if _has_concurrent_server_change(existing.date_modification, base_dt):
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="Modification concurrente détectée (RM-18).",
            server_date_modification=existing.date_modification,
        )

    if op.type_action == "suppression":
        existing.date_suppression = now
        existing.date_modification = now
        return None

    for field in ("titre", "description", "duree_estimee", "priorite", "statut", "nb_reports"):
        if field in op.payload:
            setattr(existing, field, op.payload[field])
    if "date_prevue" in op.payload:
        existing.date_prevue = _parse_date(op.payload["date_prevue"])
    if "heure_debut" in op.payload:
        existing.heure_debut = _parse_time(op.payload["heure_debut"])
    existing.date_modification = now
    return None


def _apply_bilan_op(
    db: Session, user_id: str, op: SyncOperationIn, now: datetime
) -> SyncConflictOut | None:
    existing = db.get(Bilan, op.id_entite)
    if existing and existing.id_utilisateur != user_id:
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="RM-01: ressource appartenant à un autre utilisateur.",
            server_date_modification=existing.date_modification,
        )

    p = op.payload
    if op.type_action == "creation":
        if existing:
            return None
        date_bilan = _parse_date(p.get("date_bilan"))
        if not date_bilan:
            return SyncConflictOut(
                id_operation=op.id_operation,
                type_entite=op.type_entite,
                id_entite=op.id_entite,
                raison="date_bilan requise.",
                server_date_modification=now,
            )
        same_day = db.scalar(
            select(Bilan).where(Bilan.id_utilisateur == user_id, Bilan.date_bilan == date_bilan)
        )
        if same_day:
            return SyncConflictOut(
                id_operation=op.id_operation,
                type_entite=op.type_entite,
                id_entite=op.id_entite,
                raison="RM-08/RM-18: un bilan existe déjà pour cette date côté serveur.",
                server_date_modification=same_day.date_modification,
            )
        db.add(
            Bilan(
                id_bilan=op.id_entite,
                id_utilisateur=user_id,
                date_bilan=date_bilan,
                commentaire_general=str(p.get("commentaire_general", "")),
                date_validation=_parse_dt(p.get("date_validation")),
                statut_bilan=str(p.get("statut_bilan", "brouillon")),
                date_modification=now,
            )
        )
        return None

    if not existing:
        return SyncConflictOut(
            id_operation=op.id_operation,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            raison="Bilan inexistant côté serveur.",
            server_date_modification=now,
        )

    if op.type_action == "suppression":
        existing.date_suppression = now
        existing.date_modification = now
        return None

    if "commentaire_general" in p:
        existing.commentaire_general = str(p["commentaire_general"])
    if "statut_bilan" in p:
        existing.statut_bilan = str(p["statut_bilan"])
    if "date_validation" in p:
        existing.date_validation = _parse_dt(p["date_validation"])
    existing.date_modification = now
    return None


@router.post("/push", response_model=SyncPushResponse)
def sync_push(
    payload: SyncPushRequest,
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> SyncPushResponse:
    applied_ids: list[str] = []
    skipped_ids: list[str] = []
    conflicts: list[SyncConflictOut] = []

    handlers = {
        "utilisateur": _apply_utilisateur_op,
        "preference": _apply_preference_op,
        "objectif": _apply_objectif_op,
        "programme": _apply_programme_op,
        "etape": _apply_etape_op,
        "tache": _apply_tache_op,
        "bilan": _apply_bilan_op,
    }

    for op in payload.operations:
        already = db.get(SynchronisationLog, op.id_operation)
        if already:
            skipped_ids.append(op.id_operation)
            continue

        now = utc_now()
        handler = handlers[op.type_entite]
        conflict = handler(db, current_user.id_utilisateur, op, now)

        log_entry = SynchronisationLog(
            id_operation=op.id_operation,
            id_utilisateur=current_user.id_utilisateur,
            type_entite=op.type_entite,
            id_entite=op.id_entite,
            type_action=op.type_action,
            date_operation=op.date_operation.replace(tzinfo=None),
            statut="conflit" if conflict else "appliquee",
            details_erreur=conflict.raison if conflict else "",
        )
        db.add(log_entry)

        if conflict:
            conflicts.append(conflict)
        else:
            db.flush()
            applied_ids.append(op.id_operation)

    db.commit()
    return SyncPushResponse(
        applied_ids=applied_ids,
        skipped_idempotent_ids=skipped_ids,
        conflicts=conflicts,
    )


@router.get("/pull", response_model=SyncPullResponse)
def sync_pull(
    since: datetime | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: Utilisateur = Depends(get_current_user),
) -> SyncPullResponse:
    since_naive = since.replace(tzinfo=None) if since else None
    server_time = utc_now()

    pref = db.scalar(select(Preference).where(Preference.id_utilisateur == current_user.id_utilisateur))
    pref_dict = None
    if pref and (since_naive is None or pref.date_modification > since_naive):
        pref_dict = {
            "id_preference": pref.id_preference,
            "theme": pref.theme,
            "premier_jour_semaine": pref.premier_jour_semaine,
            "format_heure": pref.format_heure,
            "heure_bilan": pref.heure_bilan,
            "delai_verrouillage": pref.delai_verrouillage,
            "ia_active": pref.ia_active,
            "notif_taches_actives": pref.notif_taches_actives,
            "notif_bilan_active": pref.notif_bilan_active,
            "notif_alertes_actives": pref.notif_alertes_actives,
            "masquer_contenu_notif": pref.masquer_contenu_notif,
            "date_modification": pref.date_modification.isoformat(),
        }

    obj_stmt = select(Objectif).where(Objectif.id_utilisateur == current_user.id_utilisateur)
    prog_stmt = (
        select(Programme)
        .join(Objectif, Objectif.id_objectif == Programme.id_objectif)
        .where(Objectif.id_utilisateur == current_user.id_utilisateur)
    )
    etape_stmt = (
        select(Etape)
        .join(Programme, Programme.id_programme == Etape.id_programme)
        .join(Objectif, Objectif.id_objectif == Programme.id_objectif)
        .where(Objectif.id_utilisateur == current_user.id_utilisateur)
    )
    tache_stmt = select(Tache).where(Tache.id_utilisateur == current_user.id_utilisateur)
    bilan_stmt = select(Bilan).where(Bilan.id_utilisateur == current_user.id_utilisateur)

    if since_naive is not None:
        obj_stmt = obj_stmt.where(Objectif.date_modification > since_naive)
        prog_stmt = prog_stmt.where(Programme.date_modification > since_naive)
        etape_stmt = etape_stmt.where(Etape.date_modification > since_naive)
        tache_stmt = tache_stmt.where(Tache.date_modification > since_naive)
        bilan_stmt = bilan_stmt.where(Bilan.date_modification > since_naive)

    objectifs = db.scalars(obj_stmt).all()
    programmes = db.scalars(prog_stmt).all()
    etapes = db.scalars(etape_stmt).all()
    taches = db.scalars(tache_stmt).all()
    bilans = db.scalars(bilan_stmt).all()

    return SyncPullResponse(
        server_time=server_time,
        preference=pref_dict,
        objectifs=[
            {
                "id_objectif": o.id_objectif,
                "id_utilisateur": o.id_utilisateur,
                "titre": o.titre,
                "description": o.description,
                "categorie": o.categorie,
                "type_periode": o.type_periode,
                "date_debut": o.date_debut.isoformat() if o.date_debut else None,
                "date_echeance": o.date_echeance.isoformat() if o.date_echeance else None,
                "priorite": o.priorite,
                "resultat_attendu": o.resultat_attendu,
                "mode_progression": o.mode_progression,
                "progression_pourcent": float(o.progression_pourcent),
                "statut": o.statut,
                "date_creation": o.date_creation.isoformat(),
                "date_modification": o.date_modification.isoformat(),
                "date_suppression": o.date_suppression.isoformat() if o.date_suppression else None,
            }
            for o in objectifs
        ],
        programmes=[
            {
                "id_programme": p.id_programme,
                "id_objectif": p.id_objectif,
                "numero_version": p.numero_version,
                "origine": p.origine,
                "statut": p.statut,
                "date_creation": p.date_creation.isoformat(),
                "date_validation": p.date_validation.isoformat() if p.date_validation else None,
                "valide_par_utilisateur": p.valide_par_utilisateur,
                "date_modification": p.date_modification.isoformat(),
                "date_suppression": p.date_suppression.isoformat() if p.date_suppression else None,
            }
            for p in programmes
        ],
        etapes=[
            {
                "id_etape": e.id_etape,
                "id_programme": e.id_programme,
                "titre": e.titre,
                "description": e.description,
                "ordre": e.ordre,
                "date_debut_prevue": e.date_debut_prevue.isoformat() if e.date_debut_prevue else None,
                "date_fin_prevue": e.date_fin_prevue.isoformat() if e.date_fin_prevue else None,
                "statut": e.statut,
                "date_modification": e.date_modification.isoformat(),
                "date_suppression": e.date_suppression.isoformat() if e.date_suppression else None,
            }
            for e in etapes
        ],
        taches=[
            {
                "id_tache": t.id_tache,
                "id_utilisateur": t.id_utilisateur,
                "id_etape": t.id_etape,
                "id_objectif": t.id_objectif,
                "id_tache_origine": t.id_tache_origine,
                "titre": t.titre,
                "description": t.description,
                "date_prevue": t.date_prevue.isoformat() if t.date_prevue else None,
                "heure_debut": t.heure_debut.isoformat() if t.heure_debut else None,
                "duree_estimee": t.duree_estimee,
                "priorite": t.priorite,
                "statut": t.statut,
                "origine": t.origine,
                "nb_reports": t.nb_reports,
                "date_creation": t.date_creation.isoformat(),
                "date_modification": t.date_modification.isoformat(),
                "date_suppression": t.date_suppression.isoformat() if t.date_suppression else None,
            }
            for t in taches
        ],
        bilans=[
            {
                "id_bilan": b.id_bilan,
                "id_utilisateur": b.id_utilisateur,
                "date_bilan": b.date_bilan.isoformat(),
                "commentaire_general": b.commentaire_general,
                "date_validation": b.date_validation.isoformat() if b.date_validation else None,
                "statut_bilan": b.statut_bilan,
                "date_modification": b.date_modification.isoformat(),
                "date_suppression": b.date_suppression.isoformat() if b.date_suppression else None,
            }
            for b in bilans
        ],
    )

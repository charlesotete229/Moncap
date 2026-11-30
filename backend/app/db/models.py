from datetime import date, datetime, time

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


class Utilisateur(Base):
    __tablename__ = "utilisateur"

    id_utilisateur: Mapped[str] = mapped_column(String(36), primary_key=True)
    nom: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    prenom: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    mot_de_passe_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    mode_compte: Mapped[str] = mapped_column(String(20), default="distant", nullable=False)
    statut_compte: Mapped[str] = mapped_column(String(20), default="actif", nullable=False)
    date_creation: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_suppression: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Preference(Base):
    __tablename__ = "preference"

    id_preference: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_utilisateur: Mapped[str] = mapped_column(
        String(36), ForeignKey("utilisateur.id_utilisateur", ondelete="CASCADE"), unique=True, nullable=False
    )
    theme: Mapped[str] = mapped_column(String(20), default="auto", nullable=False)
    premier_jour_semaine: Mapped[str] = mapped_column(String(20), default="lundi", nullable=False)
    format_heure: Mapped[str] = mapped_column(String(10), default="24h", nullable=False)
    heure_bilan: Mapped[str] = mapped_column(String(5), default="20:00", nullable=False)
    delai_verrouillage: Mapped[int] = mapped_column(Integer, default=60, nullable=False)
    ia_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notif_taches_actives: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notif_bilan_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notif_alertes_actives: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    masquer_contenu_notif: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)


class Objectif(Base):
    __tablename__ = "objectif"

    id_objectif: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_utilisateur: Mapped[str] = mapped_column(
        String(36), ForeignKey("utilisateur.id_utilisateur", ondelete="CASCADE"), nullable=False, index=True
    )
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    categorie: Mapped[str] = mapped_column(String(100), default="personnel", nullable=False)
    type_periode: Mapped[str] = mapped_column(String(20), nullable=False)
    date_debut: Mapped[date | None] = mapped_column(Date, nullable=True)
    date_echeance: Mapped[date | None] = mapped_column(Date, nullable=True)
    priorite: Mapped[str] = mapped_column(String(20), default="moyenne", nullable=False)
    resultat_attendu: Mapped[str] = mapped_column(Text, default="", nullable=False)
    mode_progression: Mapped[str] = mapped_column(String(20), default="etapes", nullable=False)
    progression_pourcent: Mapped[float] = mapped_column(Numeric(5, 2), default=0.0, nullable=False)
    statut: Mapped[str] = mapped_column(String(20), default="actif", nullable=False)
    date_creation: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_suppression: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Programme(Base):
    __tablename__ = "programme"
    __table_args__ = (UniqueConstraint("id_objectif", "numero_version", name="uq_prog_obj_ver"),)

    id_programme: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_objectif: Mapped[str] = mapped_column(
        String(36), ForeignKey("objectif.id_objectif", ondelete="CASCADE"), nullable=False, index=True
    )
    numero_version: Mapped[int] = mapped_column(Integer, nullable=False)
    origine: Mapped[str] = mapped_column(String(30), default="manuelle", nullable=False)
    statut: Mapped[str] = mapped_column(String(20), default="actif", nullable=False)
    date_creation: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_validation: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    valide_par_utilisateur: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_suppression: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Etape(Base):
    __tablename__ = "etape"

    id_etape: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_programme: Mapped[str] = mapped_column(
        String(36), ForeignKey("programme.id_programme", ondelete="CASCADE"), nullable=False, index=True
    )
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    ordre: Mapped[int] = mapped_column(Integer, nullable=False)
    date_debut_prevue: Mapped[date | None] = mapped_column(Date, nullable=True)
    date_fin_prevue: Mapped[date | None] = mapped_column(Date, nullable=True)
    statut: Mapped[str] = mapped_column(String(20), default="a_faire", nullable=False)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_suppression: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Tache(Base):
    __tablename__ = "tache"

    id_tache: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_utilisateur: Mapped[str] = mapped_column(
        String(36), ForeignKey("utilisateur.id_utilisateur", ondelete="CASCADE"), nullable=False, index=True
    )
    id_etape: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("etape.id_etape", ondelete="SET NULL"), nullable=True
    )
    id_objectif: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("objectif.id_objectif", ondelete="SET NULL"), nullable=True
    )
    id_tache_origine: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("tache.id_tache", ondelete="SET NULL"), nullable=True
    )
    titre: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    date_prevue: Mapped[date | None] = mapped_column(Date, nullable=True)
    heure_debut: Mapped[time | None] = mapped_column(Time, nullable=True)
    duree_estimee: Mapped[int | None] = mapped_column(Integer, nullable=True)
    priorite: Mapped[str] = mapped_column(String(20), default="moyenne", nullable=False)
    statut: Mapped[str] = mapped_column(String(30), default="a_faire", nullable=False)
    origine: Mapped[str] = mapped_column(String(30), default="manuelle", nullable=False)
    nb_reports: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    date_creation: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_suppression: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class HistoriqueTache(Base):
    __tablename__ = "historique_tache"

    id_historique: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_tache: Mapped[str] = mapped_column(
        String(36), ForeignKey("tache.id_tache", ondelete="CASCADE"), nullable=False, index=True
    )
    type_evenement: Mapped[str] = mapped_column(String(30), nullable=False)
    ancien_statut: Mapped[str | None] = mapped_column(String(40), nullable=True)
    nouveau_statut: Mapped[str | None] = mapped_column(String(40), nullable=True)
    ancienne_date_prevue: Mapped[date | None] = mapped_column(Date, nullable=True)
    nouvelle_date_prevue: Mapped[date | None] = mapped_column(Date, nullable=True)
    ancienne_heure_debut: Mapped[time | None] = mapped_column(Time, nullable=True)
    nouvelle_heure_debut: Mapped[time | None] = mapped_column(Time, nullable=True)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    commentaire: Mapped[str] = mapped_column(Text, default="", nullable=False)


class Bilan(Base):
    __tablename__ = "bilan"
    __table_args__ = (UniqueConstraint("id_utilisateur", "date_bilan", name="uq_bilan_user_date"),)

    id_bilan: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_utilisateur: Mapped[str] = mapped_column(
        String(36), ForeignKey("utilisateur.id_utilisateur", ondelete="CASCADE"), nullable=False
    )
    date_bilan: Mapped[date] = mapped_column(Date, nullable=False)
    commentaire_general: Mapped[str] = mapped_column(Text, default="", nullable=False)
    date_validation: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    statut_bilan: Mapped[str] = mapped_column(String(20), default="brouillon", nullable=False)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_suppression: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class SynchronisationLog(Base):
    __tablename__ = "synchronisation"

    id_operation: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_utilisateur: Mapped[str] = mapped_column(
        String(36), ForeignKey("utilisateur.id_utilisateur", ondelete="CASCADE"), nullable=False, index=True
    )
    type_entite: Mapped[str] = mapped_column(String(64), nullable=False)
    id_entite: Mapped[str] = mapped_column(String(36), nullable=False)
    type_action: Mapped[str] = mapped_column(String(20), nullable=False)
    date_operation: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    statut: Mapped[str] = mapped_column(String(20), default="appliquee", nullable=False)
    details_erreur: Mapped[str] = mapped_column(Text, default="", nullable=False)


class RecommandationIA(Base):
    __tablename__ = "recommandation_ia"

    id_recommandation: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_utilisateur: Mapped[str] = mapped_column(
        String(36), ForeignKey("utilisateur.id_utilisateur", ondelete="CASCADE"), nullable=False, index=True
    )
    id_objectif: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("objectif.id_objectif", ondelete="SET NULL"), nullable=True
    )
    type_recommandation: Mapped[str] = mapped_column(String(100), nullable=False)
    contenu: Mapped[str] = mapped_column(Text, nullable=False)
    date_generation: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    statut_recommandation: Mapped[str] = mapped_column(String(20), default="en_attente", nullable=False)
    contexte_analyse: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_suppression: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class ConversationIA(Base):
    __tablename__ = "conversation_ia"

    id_conversation: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_utilisateur: Mapped[str] = mapped_column(
        String(36), ForeignKey("utilisateur.id_utilisateur", ondelete="CASCADE"), nullable=False, index=True
    )
    titre: Mapped[str] = mapped_column(String(255), default="Nouvelle conversation", nullable=False)
    date_creation: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_suppression: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class MessageIA(Base):
    __tablename__ = "message_ia"

    id_message: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_conversation: Mapped[str] = mapped_column(
        String(36), ForeignKey("conversation_ia.id_conversation", ondelete="CASCADE"), nullable=False, index=True
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    contenu: Mapped[str] = mapped_column(Text, nullable=False)
    date_envoi: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    metadonnees: Mapped[str] = mapped_column(Text, default="{}", nullable=False)


class EvaluationBilan(Base):
    __tablename__ = "evaluation_bilan"
    __table_args__ = (UniqueConstraint("id_bilan", "id_tache", name="uq_eval_bilan_tache"),)

    id_evaluation: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_bilan: Mapped[str] = mapped_column(
        String(36), ForeignKey("bilan.id_bilan", ondelete="CASCADE"), nullable=False, index=True
    )
    id_tache: Mapped[str] = mapped_column(
        String(36), ForeignKey("tache.id_tache", ondelete="CASCADE"), nullable=False, index=True
    )
    statut_evalue: Mapped[str] = mapped_column(String(30), nullable=False)
    commentaire: Mapped[str] = mapped_column(Text, default="", nullable=False)
    date_evaluation: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)


class DisponibiliteHabituelle(Base):
    __tablename__ = "disponibilite_habituelle"

    id_disponibilite: Mapped[str] = mapped_column(String(36), primary_key=True)
    id_utilisateur: Mapped[str] = mapped_column(
        String(36), ForeignKey("utilisateur.id_utilisateur", ondelete="CASCADE"), nullable=False, index=True
    )
    jour_semaine: Mapped[int] = mapped_column(Integer, nullable=False)
    heure_debut: Mapped[time] = mapped_column(Time, nullable=False)
    heure_fin: Mapped[time] = mapped_column(Time, nullable=False)
    actif: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    date_modification: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    date_suppression: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

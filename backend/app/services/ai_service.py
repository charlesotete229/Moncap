from datetime import date, timedelta
import json
from typing import Any, Callable

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models import Bilan, EvaluationBilan, Objectif, Tache
from app.domain.productivity import compute_productivity_stats
from app.schemas.api import (
    AiProgrammeGenerateRequest,
    AiReajustementTaskProposal,
    AiSuggestedStepOut,
    AiSuggestedTaskOut,
)

LlmTransport = Callable[[list[dict[str, str]]], str]


def build_minimal_user_context(db: Session, user_id: str) -> dict[str, Any]:
    """
    Construit un contexte minimal et anonymisé pour l'IA (RM-01, RM-20).
    Aucune donnée sensible (email, hash, identifiants d'autres utilisateurs) n'est incluse.
    """
    objectifs = db.scalars(
        select(Objectif)
        .where(
            Objectif.id_utilisateur == user_id,
            Objectif.date_suppression.is_(None),
            Objectif.statut == "actif",
        )
        .limit(10)
    ).all()

    taches = db.scalars(
        select(Tache)
        .where(
            Tache.id_utilisateur == user_id,
            Tache.date_suppression.is_(None),
            Tache.statut.in_(["a_faire", "en_cours"]),
        )
        .order_by(Tache.date_prevue.asc())
        .limit(15)
    ).all()

    bilans = db.scalars(
        select(Bilan)
        .where(
            Bilan.id_utilisateur == user_id,
            Bilan.date_suppression.is_(None),
        )
        .order_by(Bilan.date_bilan.desc())
        .limit(5)
    ).all()

    return {
        "objectifs_actifs": [
            {
                "titre": o.titre,
                "periode": o.type_periode,
                "priorite": o.priorite,
                "progression_pourcent": float(o.progression_pourcent),
            }
            for o in objectifs
        ],
        "taches_en_attente": [
            {
                "titre": t.titre,
                "date_prevue": t.date_prevue.isoformat() if t.date_prevue else None,
                "priorite": t.priorite,
                "duree_estimee": t.duree_estimee,
                "nb_reports": t.nb_reports,
            }
            for t in taches
        ],
        "bilans_recents": [
            {"date": b.date_bilan.isoformat(), "statut": b.statut_bilan} for b in bilans
        ],
    }


def _call_external_llm(messages: list[dict[str, str]]) -> str:
    url = f"{settings.ai_provider_base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.ai_provider_api_key}",
        "Content-Type": "application/json",
    }
    body = {
        "model": settings.ai_provider_model,
        "messages": messages,
        "temperature": 0.3,
    }
    with httpx.Client(timeout=20.0) as client:
        res = client.post(url, headers=headers, json=body)
        res.raise_for_status()
        data = res.json()
    return str(data["choices"][0]["message"]["content"]).strip()


def check_clarification_questions(req: AiProgrammeGenerateRequest) -> list[str]:
    """Détermine si des précisions sont nécessaires avant de générer un programme (3.3 / 8.3)."""
    questions: list[str] = []
    if len(req.description_objectif.strip()) < 15:
        questions.append("Pouvez-vous préciser le résultat concret attendu pour cet objectif ?")
    if req.disponibilite_hebdo_heures is None:
        questions.append("Combien d'heures par semaine pouvez-vous consacrer à cet objectif ?")
    if not req.niveau:
        questions.append("Quel est votre niveau actuel sur ce sujet (débutant, intermédiaire, avancé) ?")
    return questions


def synthesize_programme_proposal(
    req: AiProgrammeGenerateRequest,
    llm_call: LlmTransport | None = None,
) -> tuple[str, list[AiSuggestedStepOut]]:
    """Génère une structure d'étapes et de tâches (LLM si configuré, sinon moteur structuré)."""
    heures = req.disponibilite_hebdo_heures or 4.0
    duree_session = 45 if heures >= 3 else 30

    if llm_call or settings.ai_provider_api_key:
        caller = llm_call or _call_external_llm
        system_prompt = (
            "Tu es un assistant de productivité. Réponds uniquement en JSON valide de forme "
            '{"resume": str, "etapes": [{"ordre": int, "titre": str, "description": str, '
            '"taches": [{"titre": str, "duree_estimee": int, "priorite": "moyenne"|"haute"}]}]}.'
        )
        user_prompt = (
            f"Objectif: {req.description_objectif}\n"
            f"Niveau: {req.niveau or 'non précisé'}\n"
            f"Disponibilité: {heures}h/semaine\n"
            f"Contraintes: {req.contraintes or 'aucune'}"
        )
        try:
            raw = caller(
                [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ]
            )
            parsed = json.loads(raw)
            etapes = [
                AiSuggestedStepOut(
                    ordre=int(e.get("ordre", idx + 1)),
                    titre=str(e["titre"]),
                    description=str(e.get("description", "")),
                    taches=[
                        AiSuggestedTaskOut(
                            titre=str(t["titre"]),
                            duree_estimee=max(10, int(t.get("duree_estimee", duree_session))),
                            priorite=t.get("priorite", "moyenne"),
                        )
                        for t in e.get("taches", [])
                    ],
                )
                for idx, e in enumerate(parsed.get("etapes", []))
            ]
            if etapes:
                return str(parsed.get("resume", "Programme généré par IA")), etapes
        except Exception:
            # Repli sécurisé vers le générateur structuré en cas d'erreur LLM ou JSON invalide.
            pass

    resume = (
        f"Plan progressif en 3 étapes ({heures:.1f} h/semaine, niveau {req.niveau or 'standard'}) "
        f"pour : {req.description_objectif.strip()}"
    )
    etapes = [
        AiSuggestedStepOut(
            ordre=1,
            titre="Cadrage et bases",
            description="Définir les prérequis, ressources et premiers jalons mesurables.",
            taches=[
                AiSuggestedTaskOut(
                    titre="Lister les ressources et prérequis essentiels",
                    duree_estimee=duree_session,
                    priorite="haute",
                ),
                AiSuggestedTaskOut(
                    titre="Réaliser une première session pratique de prise en main",
                    duree_estimee=duree_session,
                    priorite="moyenne",
                ),
            ],
        ),
        AiSuggestedStepOut(
            ordre=2,
            titre="Exécution régulière",
            description="Mettre en place le rythme hebdomadaire et traiter le cœur de l'objectif.",
            taches=[
                AiSuggestedTaskOut(
                    titre="Avancer sur le bloc principal de la semaine",
                    duree_estimee=duree_session,
                    priorite="haute",
                ),
                AiSuggestedTaskOut(
                    titre="Faire un point intermédiaire et ajuster les blocages",
                    duree_estimee=30,
                    priorite="moyenne",
                ),
            ],
        ),
        AiSuggestedStepOut(
            ordre=3,
            titre="Consolidation et validation",
            description="Finaliser les livrables et vérifier le résultat attendu.",
            taches=[
                AiSuggestedTaskOut(
                    titre="Vérifier l'atteinte des critères de réussite",
                    duree_estimee=duree_session,
                    priorite="haute",
                ),
            ],
        ),
    ]
    return resume, etapes


def generate_chat_reply(
    question: str,
    context: dict[str, Any],
    llm_call: LlmTransport | None = None,
) -> tuple[str, list[str], str]:
    """
    Produit une réponse conversationnelle ancrée dans le contexte autorisé (3.11 / RM-20).
    """
    donnees_utilisees: list[str] = []
    if context["objectifs_actifs"]:
        donnees_utilisees.append(f"{len(context['objectifs_actifs'])} objectif(s) actif(s)")
    if context["taches_en_attente"]:
        donnees_utilisees.append(f"{len(context['taches_en_attente'])} tâche(s) en attente")
    if context["bilans_recents"]:
        donnees_utilisees.append(f"{len(context['bilans_recents'])} bilan(s) récent(s)")

    if llm_call or settings.ai_provider_api_key:
        caller = llm_call or _call_external_llm
        system_prompt = (
            "Tu es l'assistant Moncap. Réponds en français de façon concise et actionnable. "
            "Ne prétends jamais connaître une information absente du contexte JSON fourni."
        )
        try:
            reply = caller(
                [
                    {"role": "system", "content": system_prompt},
                    {
                        "role": "user",
                        "content": f"Contexte utilisateur: {json.dumps(context, ensure_ascii=False)}\n\nQuestion: {question}",
                    },
                ]
            )
            return reply, donnees_utilisees, "llm_externe"
        except Exception:
            pass

    objectifs = context["objectifs_actifs"]
    taches = context["taches_en_attente"]
    if not objectifs and not taches:
        return (
            "Je ne dispose encore d'aucun objectif actif ni d'aucune tâche planifiée dans votre espace. "
            "Ajoutez un premier objectif ou décrivez-moi votre but pour que je vous aide à le structurer.",
            donnees_utilisees,
            "assistant_structure",
        )

    lignes: list[str] = []
    if taches:
        prioritaires = [
            t
            for t in taches
            if t["priorite"] in ("critique", "haute") or (t.get("nb_reports") or 0) > 0
        ]
        cibles = (prioritaires or taches)[:3]
        titres = ", ".join(f"« {t['titre']} »" for t in cibles)
        lignes.append(f"Priorités conseillées d'après vos tâches enregistrées : {titres}.")
        reportees = [t for t in taches if (t.get("nb_reports") or 0) > 0]
        if reportees:
            lignes.append(
                f"Attention : {len(reportees)} tâche(s) ont déjà été reportées ; "
                "envisagez de les découper en sessions plus courtes."
            )
    else:
        lignes.append("Vous n'avez aucune tâche en attente enregistrée pour le moment.")

    if objectifs:
        top_obj = objectifs[0]
        lignes.append(
            f"Objectif actif principal repéré : « {top_obj['titre']} » "
            f"({top_obj['progression_pourcent']}% d'avancement)."
        )

    return " ".join(lignes), donnees_utilisees, "assistant_structure"


def analyze_user_productivity_recommendations(
    db: Session,
    user_id: str,
    today: date,
) -> list[dict[str, Any]]:
    """
    Analyse les bilans, retards et reports de l'utilisateur pour générer des conseils contextualisés (3.9).
    Signale explicitement les limites lorsque les données sont insuffisantes.
    """
    eval_rows = db.scalars(
        select(EvaluationBilan.statut_evalue)
        .join(Bilan, Bilan.id_bilan == EvaluationBilan.id_bilan)
        .where(Bilan.id_utilisateur == user_id, Bilan.date_suppression.is_(None))
    ).all()
    stats = compute_productivity_stats(eval_rows)

    pending_tasks = db.scalars(
        select(Tache).where(
            Tache.id_utilisateur == user_id,
            Tache.date_suppression.is_(None),
            Tache.statut.in_(["a_faire", "en_cours"]),
        )
    ).all()
    overdue_tasks = [t for t in pending_tasks if t.date_prevue and t.date_prevue < today]
    repeatedly_postponed = [t for t in pending_tasks if t.nb_reports >= 2]

    limites: str | None = None
    if stats.total_evaluees < 3:
        limites = (
            f"Données limitées ({stats.total_evaluees} évaluation(s) en bilan) : "
            "les tendances de productivité restent indicatives."
        )

    recommendations: list[dict[str, Any]] = []
    base_context = {
        "total_evaluees": stats.total_evaluees,
        "taux_realisation_pondere": stats.taux_realisation_pondere,
        "taux_report": stats.taux_report,
        "overdue_count": len(overdue_tasks),
        "postponed_2plus_count": len(repeatedly_postponed),
        "limites_donnees": limites,
    }

    if overdue_tasks:
        top_overdue = overdue_tasks[0]
        recommendations.append(
            {
                "id_objectif": top_overdue.id_objectif,
                "type_recommandation": "reajustement_charge",
                "contenu": (
                    f"{len(overdue_tasks)} tâche(s) sont en retard (ex. « {top_overdue.titre} »). "
                    "Replanifiez les priorités ou lancez un réajustement sur l'objectif concerné."
                ),
                "limites_donnees": limites,
                "contexte": base_context,
            }
        )

    if repeatedly_postponed or (stats.taux_report is not None and stats.taux_report >= 30.0):
        recommendations.append(
            {
                "id_objectif": repeatedly_postponed[0].id_objectif if repeatedly_postponed else None,
                "type_recommandation": "decoupage_taches",
                "contenu": (
                    "Plusieurs tâches sont reportées de façon répétée. "
                    "Réduisez leur durée estimée en blocs de 25 à 45 minutes pour faciliter le démarrage."
                ),
                "limites_donnees": limites,
                "contexte": base_context,
            }
        )

    if not recommendations:
        if stats.taux_realisation_pondere is not None and stats.taux_realisation_pondere >= 75.0:
            contenu = (
                f"Votre taux de réalisation pondéré est solide ({stats.taux_realisation_pondere}%). "
                "Maintenez ce rythme sans surcharger vos journées."
            )
        else:
            contenu = (
                "Enregistrez quelques bilans quotidiens supplémentaires pour obtenir "
                "des conseils personnalisés sur vos durées et créneaux les plus efficaces."
            )
        recommendations.append(
            {
                "id_objectif": None,
                "type_recommandation": "suivi_rythme",
                "contenu": contenu,
                "limites_donnees": limites,
                "contexte": base_context,
            }
        )

    return recommendations


def build_reajustement_tasks(
    remaining_tasks: list[Tache],
    start_date: date,
    disponibilite_hebdo_heures: float | None = None,
) -> list[AiReajustementTaskProposal]:
    """
    Répartit les tâches restantes sur un calendrier réaliste (3.10).
    Si une tâche a été souvent reportée, propose une durée allégée (plafonnée à 45 min).
    """
    max_tasks_per_day = 2 if (disponibilite_hebdo_heures or 5.0) < 6.0 else 3
    proposals: list[AiReajustementTaskProposal] = []

    for idx, task in enumerate(remaining_tasks):
        day_offset = (idx // max_tasks_per_day) + 1
        target_date = start_date + timedelta(days=day_offset)
        base_duration = task.duree_estimee or 45
        adjusted_duration = min(base_duration, 45) if task.nb_reports >= 2 else base_duration

        proposals.append(
            AiReajustementTaskProposal(
                id_tache_origine=task.id_tache,
                titre=task.titre,
                description=task.description,
                date_prevue=target_date,
                heure_debut=task.heure_debut,
                duree_estimee=max(15, adjusted_duration),
                priorite=task.priorite if task.priorite in ("basse", "moyenne", "haute", "critique") else "moyenne",
            )
        )

    return proposals

"""
Logique métier de productivité — miroir Python de mobile/src/domain/productivity.ts.
Implémente RM-11 et RM-12.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

StatutEvaluation = str  # 'terminee' | 'partiellement_realisee' | 'non_realisee' | 'reportee'

POIDS: dict[str, float] = {
    "terminee": 1.0,
    "partiellement_realisee": 0.5,
    "non_realisee": 0.0,
}


@dataclass(frozen=True)
class ProductivityStats:
    total_evaluees: int
    terminees: int
    partielles: int
    non_realisees: int
    reportees: int
    taux_realisation_pondere: float | None
    """RM-12 : (terminées + 0,5 × partielles) / clôturées × 100. None si aucune tâche clôturée."""
    taux_report: float | None
    """Pourcentage de tâches reportées sur l'ensemble des évaluations. None si aucune évaluation."""


def compute_productivity_stats(
    statuts: Sequence[StatutEvaluation],
) -> ProductivityStats:
    """
    Calcule les indicateurs de productivité à partir d'une liste de statuts d'évaluation.

    RM-11 : les tâches reportées sont exclues du dénominateur du taux de réalisation.
    RM-12 : taux pondéré = (terminées + 0,5 × partielles) / clôturées × 100.
    """
    terminees = 0
    partielles = 0
    non_realisees = 0
    reportees = 0

    for s in statuts:
        if s == "terminee":
            terminees += 1
        elif s == "partiellement_realisee":
            partielles += 1
        elif s == "non_realisee":
            non_realisees += 1
        elif s == "reportee":
            reportees += 1

    cloturees = terminees + partielles + non_realisees
    total_evaluees = cloturees + reportees

    if cloturees > 0:
        score = (
            terminees * POIDS["terminee"]
            + partielles * POIDS["partiellement_realisee"]
            + non_realisees * POIDS["non_realisee"]
        )
        taux_realisation = round(score / cloturees * 100, 2)
    else:
        taux_realisation = None

    taux_report = round(reportees / total_evaluees * 100, 2) if total_evaluees > 0 else None

    return ProductivityStats(
        total_evaluees=total_evaluees,
        terminees=terminees,
        partielles=partielles,
        non_realisees=non_realisees,
        reportees=reportees,
        taux_realisation_pondere=taux_realisation,
        taux_report=taux_report,
    )

from app.domain.productivity import compute_productivity_stats
from app.main import health_check


def test_health_check() -> None:
    res = health_check()
    assert res["status"] == "ok"


def test_productivity_stats_rm11_rm12() -> None:
    # 2 terminées (2.0) + 1 partielle (0.5) + 1 non réalisée (0.0) = 2.5 / 4 = 62.5%
    # 1 reportée exclue du dénominateur de réussite mais comptée dans taux_report (1/5 = 20%)
    stats = compute_productivity_stats(
        ["terminee", "terminee", "partiellement_realisee", "non_realisee", "reportee"]
    )
    assert stats.total_evaluees == 5
    assert stats.reportees == 1
    assert stats.taux_realisation_pondere == 62.5
    assert stats.taux_report == 20.0


def test_productivity_stats_only_postponed() -> None:
    stats = compute_productivity_stats(["reportee", "reportee"])
    assert stats.total_evaluees == 2
    assert stats.taux_realisation_pondere is None
    assert stats.taux_report == 100.0

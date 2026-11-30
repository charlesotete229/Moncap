from pathlib import Path
import sqlite3
import uuid

import pytest

SQLITE_INIT_PATH = Path(__file__).resolve().parents[2] / "db" / "sqlite" / "001_init.sql"


def _uid() -> str:
    return str(uuid.uuid4())


@pytest.fixture()
def db_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.executescript(SQLITE_INIT_PATH.read_text(encoding="utf-8"))
    yield conn
    conn.close()


def _seed_user_and_two_objectives(conn: sqlite3.Connection) -> tuple[str, str, str]:
    now = "2026-11-26T12:00:00Z"
    user_id = _uid()
    obj1_id = _uid()
    obj2_id = _uid()
    conn.execute(
        """
        INSERT INTO utilisateur (id_utilisateur, nom, prenom, mode_compte, date_creation, date_modification)
        VALUES (?, 'Dupont', 'Alex', 'local', ?, ?)
        """,
        (user_id, now, now),
    )
    for obj_id, titre in [(obj1_id, "Maîtriser FastAPI"), (obj2_id, "Courir 10 km")]:
        conn.execute(
            """
            INSERT INTO objectif (
                id_objectif, id_utilisateur, titre, type_periode, date_creation, date_modification
            ) VALUES (?, ?, ?, 'mensuel', ?, ?)
            """,
            (obj_id, user_id, titre, now, now),
        )
    return user_id, obj1_id, obj2_id


def test_schema_creates_all_expected_tables(db_conn: sqlite3.Connection) -> None:
    rows = db_conn.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    ).fetchall()
    table_names = {r[0] for r in rows}
    expected = {
        "sync_metadata",
        "utilisateur",
        "preference",
        "disponibilite_habituelle",
        "objectif",
        "recommandation_ia",
        "conversation_ia",
        "message_ia",
        "programme",
        "etape",
        "tache",
        "historique_tache",
        "bilan",
        "evaluation_bilan",
        "notification",
        "synchronisation",
    }
    assert expected.issubset(table_names)


def test_rm03_single_active_programme_per_objectif(db_conn: sqlite3.Connection) -> None:
    now = "2026-11-26T12:00:00Z"
    _, obj1_id, _ = _seed_user_and_two_objectives(db_conn)

    db_conn.execute(
        """
        INSERT INTO programme (id_programme, id_objectif, numero_version, statut, date_creation, date_modification)
        VALUES (?, ?, 1, 'actif', ?, ?)
        """,
        (_uid(), obj1_id, now, now),
    )

    with pytest.raises(sqlite3.IntegrityError):
        db_conn.execute(
            """
            INSERT INTO programme (id_programme, id_objectif, numero_version, statut, date_creation, date_modification)
            VALUES (?, ?, 2, 'actif', ?, ?)
            """,
            (_uid(), obj1_id, now, now),
        )

    # Une version proposition ou archive reste autorisée sur le même objectif.
    db_conn.execute(
        """
        INSERT INTO programme (id_programme, id_objectif, numero_version, statut, date_creation, date_modification)
        VALUES (?, ?, 2, 'proposition', ?, ?)
        """,
        (_uid(), obj1_id, now, now),
    )


def test_rm06_tache_rejects_mismatched_etape_and_objectif(db_conn: sqlite3.Connection) -> None:
    now = "2026-11-26T12:00:00Z"
    user_id, obj1_id, obj2_id = _seed_user_and_two_objectives(db_conn)
    prog_id = _uid()
    etape_id = _uid()

    db_conn.execute(
        """
        INSERT INTO programme (id_programme, id_objectif, numero_version, statut, date_creation, date_modification)
        VALUES (?, ?, 1, 'actif', ?, ?)
        """,
        (prog_id, obj1_id, now, now),
    )
    db_conn.execute(
        """
        INSERT INTO etape (id_etape, id_programme, titre, ordre, date_modification)
        VALUES (?, ?, 'Semaine 1', 1, ?)
        """,
        (etape_id, prog_id, now),
    )

    with pytest.raises(sqlite3.IntegrityError, match="RM-06"):
        db_conn.execute(
            """
            INSERT INTO tache (id_tache, id_utilisateur, id_etape, id_objectif, titre, date_creation, date_modification)
            VALUES (?, ?, ?, ?, 'Tâche incohérente', ?, ?)
            """,
            (_uid(), user_id, etape_id, obj2_id, now, now),
        )

    # Cohérente si id_objectif correspond à l'objectif du programme.
    db_conn.execute(
        """
        INSERT INTO tache (id_tache, id_utilisateur, id_etape, id_objectif, titre, date_creation, date_modification)
        VALUES (?, ?, ?, ?, 'Tâche cohérente', ?, ?)
        """,
        (_uid(), user_id, etape_id, obj1_id, now, now),
    )

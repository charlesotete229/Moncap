"""Script d'initialisation des tables ORM dans la base cible (MySQL ou SQLite)."""

from app.db.models import *  # noqa: F401, F403
from app.db.session import Base, engine


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    print("Tables initialisées avec succès.")


if __name__ == "__main__":
    init_db()

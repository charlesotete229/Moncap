from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.ai import router as ai_router
from app.api.v1.auth import router as auth_router
from app.api.v1.objectifs import router as objectifs_router
from app.api.v1.sync import router as sync_router
from app.api.v1.taches import router as taches_router
from app.core.config import settings

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="Backend API Moncap (auth, isolation RM-01/RM-19, synchronisation MySQL et orchestration IA)",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(objectifs_router)
app.include_router(taches_router)
app.include_router(sync_router)
app.include_router(ai_router)


@app.get("/health", tags=["system"])
def health_check() -> dict[str, str]:
    """Point de contrôle de disponibilité du serveur."""
    return {"status": "ok", "service": settings.app_name, "version": "1.0.0"}

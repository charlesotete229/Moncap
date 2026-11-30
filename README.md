# Moncap

Application mobile Android intelligente de gestion des objectifs et de la productivité personnelle (mode manuel complet + assistance IA optionnelle, fonctionnement hors connexion SQLite + synchronisation FastAPI / MySQL).

## Structure du projet

```text
Moncap/
├── docs/
│   ├── cahier-des-charges.md         # Spécifications fonctionnelles et règles métier (v1.1)
│   └── architecture-donnees-sync.md  # Stratégie offline-first & synchronisation SQLite ↔ MySQL
├── db/
│   ├── sqlite/001_init.sql           # Schéma local SQLite (Phase 1+)
│   └── mysql/001_init.sql            # Schéma distant MySQL 8.0+ InnoDB (Phase 2+)
├── mobile/                           # Application React Native / Expo / TypeScript (Phase 1)
└── backend/                          # API Python / FastAPI (Phase 2+)
```

## Démarrage rapide

### Backend (Python / FastAPI)
```bash
cd backend
python scripts/init_db.py
uvicorn app.main:app --reload
```

### Application mobile (Expo / Android)
```bash
cd mobile
npm install
npm run typecheck
npm test
npx expo start --android
```

## Documentation
- [Cahier des charges v1.1](docs/cahier-des-charges.md)
- [Architecture données & synchronisation](docs/architecture-donnees-sync.md)
- [Installation et déploiement (MySQL, FastAPI, APK Android)](docs/installation-et-deploiement.md)
- [Guide d'utilisation](docs/guide-utilisation.md)
- [Rapport de tests](docs/rapport-tests.md)

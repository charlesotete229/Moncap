# Rapport de tests et de validation — Moncap

**Date :** Novembre 2026  
**Périmètre :** Phases 1 à 5 (Cahier des Charges v1.1)

---

## 1. Résultats des suites automatisées

### Backend FastAPI (`python -m pytest -c backend/pytest.ini backend/tests`)
**Statut :** **13 / 13 tests passés**

| Fichier de test | Cas couverts | Résultat |
| :--- | :--- | :--- |
| [test_backend_app.py](file:///d:/WorkSpace/Moncap/backend/tests/test_backend_app.py) | `/health`, calcul pondéré `RM-11` / `RM-12` avec tâches clôturées et reportées | 3 passés |
| [test_sqlite_schema.py](file:///d:/WorkSpace/Moncap/backend/tests/test_sqlite_schema.py) | Création des 16 tables SQLite, unicité programme actif `RM-03`, triggers `RM-06` | 3 passés |
| [test_api_phase2.py](file:///d:/WorkSpace/Moncap/backend/tests/test_api_phase2.py) | Schéma OpenAPI, auth JWT, isolation `RM-01`/`RM-19`, report `RM-10`, sync Push/Pull & conflits `RM-18` | 3 passés |
| [test_api_phase3_ai.py](file:///d:/WorkSpace/Moncap/backend/tests/test_api_phase3_ai.py) | Génération IA (`proposition` `RM-04`, questions de clarification), chat contextualisé isolé `RM-20` | 2 passés |
| [test_api_phase4.py](file:///d:/WorkSpace/Moncap/backend/tests/test_api_phase4.py) | Analyse des bilans avec limites de données (`3.9`), décisions `RM-14`, réajustement `RM-15` | 2 passés |

### Application mobile (`mobile/`)
- **`npm run typecheck` (`tsc --noEmit`) :** **0 erreur TypeScript** (mode strict activé).
- **`npm test` (`node --test --experimental-transform-types ...`) :** **12 / 12 tests passés**

| Fichier de test | Cas couverts | Résultat |
| :--- | :--- | :--- |
| [productivity.test.ts](file:///d:/WorkSpace/Moncap/mobile/src/domain/__tests__/productivity.test.ts) | Formule pondérée `RM-11`/`RM-12`, validation titres/dates/durées | 2 passés |
| [programme.test.ts](file:///d:/WorkSpace/Moncap/mobile/src/repositories/__tests__/programme.test.ts) | Programmes actifs/propositions `RM-02`/`RM-03`/`RM-04` et CRUD étapes | 3 passés |
| [reajustement.test.ts](file:///d:/WorkSpace/Moncap/mobile/src/repositories/__tests__/reajustement.test.ts) | Réajustement `RM-15` (`archive` + `remplacee` + nouvelles tâches) et `updateTache` | 2 passés |
| [repositories.test.ts](file:///d:/WorkSpace/Moncap/mobile/src/repositories/__tests__/repositories.test.ts) | Profil local, objectifs, tâches, retards, bilan `RM-08`, report `RM-10`, progression `RM-13` | 1 passé |
| [aiService.test.ts](file:///d:/WorkSpace/Moncap/mobile/src/services/__tests__/aiService.test.ts) | Enregistrement local d'une proposition IA sans écraser l'actif, chat IA | 1 passé |
| [phase4Ai.test.ts](file:///d:/WorkSpace/Moncap/mobile/src/services/__tests__/phase4Ai.test.ts) | Analyse recommandations `RM-14` et réajustement validé `RM-15` | 1 passé |
| [syncService.test.ts](file:///d:/WorkSpace/Moncap/mobile/src/services/__tests__/syncService.test.ts) | Inscription/connexion + migration `local → distant` + Push/Pull SQLite | 2 passés |

---

## 2. Vérifications complémentaires & éléments hors environnement local
- **Configuration Expo & plugins natifs (`app.json` + `eas.json`) :** validée (`com.moncap.app`, SDK 52, `expo-sqlite`, `expo-secure-store`, `expo-local-authentication`, `expo-notifications`, profil APK `preview`).
- **Points à exécuter sur l'environnement cible de déploiement :**
  1. Exécution du script [001_init.sql (MySQL)](file:///d:/WorkSpace/Moncap/db/mysql/001_init.sql) sur un serveur MySQL 8.0+ réel.
  2. Génération du binaire `.apk` via `eas build -p android --profile preview` (ou `./gradlew assembleRelease` avec Android SDK) et tests manuels sur appareil Android (biométrie matérielle et notifications locales).

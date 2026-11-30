# Guide d'installation et de déploiement — Moncap

Ce guide décrit le déploiement complet des composants décrits au Cahier des Charges (v1.1) : base MySQL, API Python FastAPI et application mobile Android (React Native / Expo).

---

## 1. Prérequis
- **Base distante :** MySQL 8.0+ (moteur InnoDB)
- **Backend :** Python 3.12+
- **Mobile Android :** Node.js 22+, npm 10+, compte Expo / EAS CLI (`npm install -g eas-cli`) ou Android Studio / SDK Android pour un build local.

---

## 2. Installation de la base distante MySQL
1. Exécuter le script SQL de création :
   ```bash
   mysql -u root -p < db/mysql/001_init.sql
   ```
2. Vérifier la création de la base `moncap` et de ses 15 tables InnoDB (`utilisateur`, `preference`, `disponibilite_habituelle`, `objectif`, `programme`, `etape`, `tache`, `historique_tache`, `bilan`, `evaluation_bilan`, `recommandation_ia`, `conversation_ia`, `message_ia`, `notification`, `synchronisation`).

---

## 3. Installation et lancement du Backend FastAPI
1. Créer un fichier `backend/.env` à partir de `backend/.env.example` :
   ```env
   APP_NAME=Moncap API
   APP_ENV=production
   DATABASE_URL=mysql+pymysql://moncap:MOT_DE_PASSE@localhost:3306/moncap
   JWT_SECRET_KEY=REMPLACER_PAR_CLE_ALEATOIRE_64_OCTETS
   JWT_ALGORITHM=HS256
   ACCESS_TOKEN_EXPIRE_MINUTES=60
   AI_PROVIDER_API_KEY=VOTRE_CLE_LLM_OPTIONNELLE
   AI_PROVIDER_BASE_URL=https://api.openai.com/v1
   AI_PROVIDER_MODEL=gpt-4o-mini
   ```
2. Installer les dépendances et lancer le serveur :
   ```bash
   cd backend
   pip install -r requirements.txt
   python scripts/init_db.py
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
3. Vérifier l'état du serveur sur `http://localhost:8000/health`.
4. Exécuter la suite de tests backend :
   ```bash
   python -m pytest -c backend/pytest.ini backend/tests
   ```

---

## 4. Installation et build APK Android (`mobile/`)
1. Installer les dépendances npm :
   ```bash
   cd mobile
   npm install
   ```
2. Vérifier le typage et les tests locaux (SQLite + domaine métier) :
   ```bash
   npm run typecheck
   npm test
   ```
3. Lancer en développement sur émulateur ou téléphone Android :
   ```bash
   npx expo start --android
   ```
   *(Sur émulateur Android, l'URL par défaut `http://10.0.2.2:8000` pointe vers le `localhost:8000` de votre machine. Sur téléphone physique, renseignez l'IP locale de votre PC dans **Réglages → Compte distant & Synchronisation**.)*
4. Générer un APK Android installable (`mobile/eas.json`, profil `preview`) :
   ```bash
   cd mobile
   npx eas login
   npx eas build -p android --profile preview
   ```
   Ou en build local natif :
   ```bash
   npx expo prebuild --platform android
   cd android && ./gradlew assembleRelease
   ```

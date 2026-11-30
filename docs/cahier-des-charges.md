# CAHIER DES CHARGES
## APPLICATION MOBILE INTELLIGENTE DE GESTION DES OBJECTIFS ET DE LA PRODUCTIVITÉ PERSONNELLE
**Spécifications fonctionnelles, règles métier et conception des données**

- **Version :** 1.1 (révision de cohérence technique et fonctionnelle)
- **Date :** Novembre 2026
- **Plateforme cible :** Android
- **Backend :** Python / FastAPI
- **Base de données distante :** MySQL (InnoDB)
- **Base de données locale :** SQLite
- **Nom définitif du produit :** À définir (espace de travail : `Moncap`)

---

## INFORMATIONS SUR LE DOCUMENT

| Élément | Description |
| :--- | :--- |
| **Nature du document** | Cahier des charges fonctionnel et technique |
| **Produit** | Application mobile intelligente de gestion des objectifs et de la productivité |
| **Version** | 1.1 — version consolidée et mise en cohérence (phases, MCD, règles de calcul, synchronisation) |
| **Plateforme cible** | Android, avec possibilité d'évolution vers d'autres plateformes |
| **Technologies envisagées** | React Native / Expo, TypeScript, Python / FastAPI, MySQL, SQLite |
| **Documents complémentaires intégrés** | Règles métier détaillées et modèle conceptuel de données consolidé |

Ce document formalise le périmètre fonctionnel et les orientations techniques du produit. Les corrections apportées en v1.1 lèvent les contradictions identifiées entre le phasage projet, le modèle conceptuel de données (MCD), les règles de calcul de productivité et l'architecture hors-ligne / synchronisation.

---

## SOMMAIRE
1. Présentation générale du projet
2. Description générale de la solution
3. Spécifications fonctionnelles
4. Règles métier détaillées
5. Modèle conceptuel de données (MCD)
6. Exigences non fonctionnelles
7. Architecture technique
8. Organisation générale et parcours utilisateurs
9. Phases de développement
10. Critères de validation
11. Livrables attendus
12. Conclusion

---

## 1. PRÉSENTATION GÉNÉRALE DU PROJET

### 1.1. Contexte et justification
De nombreuses personnes définissent des objectifs personnels, académiques ou professionnels, mais éprouvent des difficultés à les transformer en actions concrètes, à organiser leur temps, à respecter leurs programmes et à mesurer leurs progrès. Les imprévus, les changements de priorités et les estimations irréalistes peuvent également rendre les programmes initiaux difficiles à suivre.

Les applications classiques de gestion de tâches permettent généralement d'enregistrer des activités et de suivre leur réalisation. Le projet vise à aller plus loin en proposant un accompagnement couvrant la définition des objectifs, leur décomposition, la planification, l'analyse des résultats et l'adaptation des programmes.

La solution sera une application mobile Android intégrant un assistant fondé sur l'intelligence artificielle. Elle conservera un mode manuel complet afin que l'utilisateur puisse gérer son organisation sans dépendre de l'IA.

### 1.2. Problématique
Comment concevoir une application mobile intelligente capable d'aider un utilisateur à définir ses objectifs, les transformer en programmes réalisables, organiser son temps, suivre ses réalisations, analyser ses performances et réajuster son organisation, tout en lui laissant le contrôle de ses décisions ?

### 1.3. Objectif général
Développer une application mobile Android de gestion des objectifs et de la productivité personnelle, combinant des fonctionnalités manuelles et un assistant intelligent pour accompagner l'utilisateur dans la planification, l'exécution et l'évaluation de ses objectifs.

### 1.4. Objectifs spécifiques
- Définir des objectifs quotidiens, hebdomadaires, mensuels ou annuels.
- Transformer les objectifs en programmes, étapes et tâches concrètes.
- Organiser les activités dans un planning personnalisé.
- Permettre la création et la gestion entièrement manuelles des objectifs et tâches.
- Suivre les réalisations et conserver les bilans.
- Calculer des indicateurs de productivité et de progression.
- Fournir des conseils contextualisés et proposer des réajustements.
- Permettre des échanges avec un assistant conversationnel IA.
- Protéger l'accès à l'espace personnel et les données de l'utilisateur.
- Assurer les fonctionnalités essentielles hors connexion et synchroniser les données.

---

## 2. DESCRIPTION GÉNÉRALE DE LA SOLUTION

### 2.1. Présentation
Chaque utilisateur disposera d'un espace personnel pour définir ses ambitions, organiser ses activités, suivre ses progrès et consulter ses résultats. Deux modes complémentaires seront disponibles :
- **Mode manuel :** l'utilisateur crée, modifie, organise et suit lui-même ses objectifs, programmes et tâches.
- **Mode assisté par IA :** l'assistant aide à comprendre les objectifs, générer des programmes, analyser les bilans, fournir des conseils et proposer des réajustements.

Les deux modes pourront être utilisés simultanément. L'IA ne sera pas obligatoire et sa désactivation ne devra pas empêcher l'utilisation des fonctionnalités manuelles.

### 2.2. Public cible
- Étudiants et apprenants
- Professionnels et salariés
- Entrepreneurs et travailleurs indépendants
- Toute personne souhaitant mieux organiser ses activités et atteindre des objectifs personnels ou professionnels

### 2.3. Principes directeurs
- **Liberté :** l'utilisateur peut tout gérer manuellement.
- **Intelligence :** l'IA intervient lorsqu'elle apporte une valeur ajoutée.
- **Adaptabilité :** les programmes peuvent évoluer selon les résultats et les contraintes.
- **Contrôle :** l'utilisateur valide les propositions importantes de l'IA.
- **Confidentialité :** chaque utilisateur conserve la maîtrise de ses données.

---

## 3. SPÉCIFICATIONS FONCTIONNELLES

### 3.1. Comptes et profils
- Démarrer en mode local (profil local identifié par UUID) ou créer directement un compte distant.
- Créer un compte, se connecter et se déconnecter, avec rattachement possible des données locales initiales lors de la création ou de la connexion au compte distant.
- Gérer et modifier les informations du profil.
- Récupérer l'accès au compte selon une procédure sécurisée côté serveur (email / jeton de réinitialisation).
- Isoler les données de chaque utilisateur.

### 3.2. Gestion des objectifs
- Créer des objectifs quotidiens, hebdomadaires, mensuels ou annuels.
- Renseigner un titre, une description, une catégorie, une période, une priorité et un résultat attendu.
- Associer un objectif à un programme actif (pouvant évoluer à travers plusieurs versions successives) et suivre son état d'avancement.
- Modifier, suspendre, terminer ou abandonner un objectif.

### 3.3. Génération intelligente de programmes
- L'utilisateur décrit son objectif en langage naturel.
- L'IA analyse la demande et sollicite des précisions si nécessaire : niveau, disponibilité, échéance, contraintes et résultat attendu.
- Elle propose des étapes, objectifs intermédiaires, tâches, durées estimées et échéances.
- L'utilisateur peut modifier, supprimer, ajouter ou réorganiser les éléments proposés avant validation.
- Aucun programme généré n'est activé sans validation explicite (il reste au statut `proposition` tant qu'il n'est pas validé, ou passe à `refuse` s'il est rejeté).

### 3.4. Planification manuelle et assistée
- En mode manuel, l'utilisateur construit librement ses programmes et son planning.
- En mode assisté, l'IA propose une organisation en fonction des objectifs et disponibilités habituelles ou ponctuelles communiquées.
- Les tâches manuelles et celles proposées par l'IA peuvent coexister dans un même planning.
- Une tâche générée par l'IA reste modifiable comme toute autre tâche.

### 3.5. Gestion des tâches
- Ajouter, consulter, modifier, supprimer et reporter une tâche.
- Renseigner le titre, la description, la date prévue, l'heure éventuelle, la durée estimée, la priorité et l'objectif (ou l'étape) associé.
- Utiliser les statuts courants de tâche : `à faire`, `en cours`, `terminée`, `partiellement réalisée`, `non réalisée` (complétés le cas échéant par l'état technique `remplacée` lors d'un réajustement de programme).
- Tracer chaque report en tant qu'action datée conservant l'ancienne et la nouvelle date prévue : après un report, la tâche est replanifiée à sa nouvelle date au statut `à faire` tout en conservant sa trace de report dans l'historique et dans le bilan du jour initial.
- Filtrer les tâches par jour, semaine, mois, période ou statut.
- Consulter les tâches en retard et les tâches reportées.

### 3.6. Planning et calendrier
- Proposer des vues journalière, hebdomadaire et mensuelle.
- Afficher les tâches, échéances et activités programmées (uniquement des programmes actifs et des tâches manuelles actives).
- Permettre le déplacement et la réorganisation des tâches.
- Permettre à l'IA de proposer une répartition différente selon les disponibilités et priorités.

### 3.7. Bilan quotidien
- L'utilisateur choisit l'heure de rappel du bilan.
- Une notification locale rappelle qu'un bilan peut être effectué.
- Le bilan affiche les tâches prévues pour la journée avec leur dernier statut connu.
- L'utilisateur confirme ou actualise les statuts (`terminée`, `partiellement réalisée`, `non réalisée`, ou choisit de reporter la tâche), ajoute des commentaires et sélectionne les tâches à reporter.
- Le bilan validé est conservé dans l'historique avec l'évaluation figée de chaque tâche pour cette journée.
- En l'absence de réponse, les tâches ne sont pas automatiquement déclarées non réalisées.

### 3.8. Analyse de productivité
- Calculer le nombre de tâches prévues, terminées, partiellement réalisées, non réalisées et reportées sur une période.
- Calculer le taux de réalisation pondéré sur les tâches évaluées (selon RM-11 et RM-12) et présenter séparément le taux/volume de report.
- Présenter l'évolution de la productivité et les tendances.
- Distinguer le taux de réalisation des tâches de la progression réelle d'un objectif.

### 3.9. Conseils personnalisés
- Analyser les bilans, retards, tâches reportées, commentaires et disponibilités connues.
- Proposer des conseils contextualisés sur les priorités, la charge de travail, la répartition et les durées.
- Présenter les limites ou incertitudes lorsque les données disponibles ne permettent pas de conclure.

### 3.10. Réajustement intelligent
- Identifier les tâches restantes et les écarts par rapport au programme actif.
- Analyser les contraintes et disponibilités actualisées.
- Proposer un calendrier révisé et des échéances adaptées.
- Présenter les changements avant leur application.
- L'utilisateur peut accepter, modifier ou refuser la proposition.

### 3.11. Assistant conversationnel IA
- Permettre à l'utilisateur de poser des questions en langage naturel sur son organisation.
- Répondre en tenant compte des informations pertinentes autorisées : objectifs, tâches, planning, disponibilités et bilans.
- Proposer des priorités et des pistes d'organisation.
- Ne pas prétendre connaître une information qui n'a pas été fournie ou enregistrée.

### 3.12. Statistiques et historique
- Consulter les bilans quotidiens, hebdomadaires, mensuels et annuels.
- Visualiser l'évolution des objectifs et les taux de réalisation.
- Consulter les objectifs atteints, partiellement atteints, abandonnés et en retard.
- Afficher des graphiques et conserver l'historique des propositions et réajustements acceptés ou refusés.

### 3.13. Notifications
- Programmer des rappels de tâches et d'échéances.
- Rappeler le bilan quotidien à l'heure choisie.
- Signaler les objectifs en retard ou les activités reportées selon les préférences.
- Permettre l'activation et la désactivation indépendante de chaque catégorie de notification (rappels de tâches, bilan quotidien, alertes de retard/report).

### 3.14. Paramètres
- Gérer le compte et le profil.
- Personnaliser chaque catégorie de notification et l'heure du bilan.
- Activer ou désactiver l'assistance IA et gérer les préférences d'utilisation des données.
- Choisir le thème clair, sombre ou automatique.
- Définir le premier jour de la semaine, le format horaire et les disponibilités habituelles (plages horaires par jour de la semaine).
- Consulter l'état de synchronisation, gérer les sauvegardes et demander la suppression des données.
- Consulter la version, les conditions d'utilisation et la politique de confidentialité.

### 3.15. Aide et assistance
- Mettre à disposition un guide d'utilisation et une FAQ.
- Permettre de contacter l'assistance.
- Permettre de signaler un problème et de soumettre une suggestion.

### 3.16. Verrouillage et protection de l'application
- Protéger l'ouverture de l'espace personnel par un code PIN et/ou l'authentification biométrique prise en charge par le téléphone.
- Prévoir le PIN comme méthode de secours lorsque la biométrie est indisponible.
- Permettre le verrouillage immédiat et le verrouillage automatique après une durée configurable.
- Protéger les données sensibles stockées localement et masquer, si l'utilisateur le souhaite, le contenu privé dans les notifications.
- Prévoir une procédure de récupération d'accès du verrouillage local adaptée au contexte :
  - Si un compte distant est connecté : réinitialisation du PIN après ré-authentification sur le compte distant.
  - En mode purement local sans compte : utilisation d'une clé/codes de secours générés lors de la configuration du PIN, ou réinitialisation de l'espace local avec avertissement explicite.

---

## 4. RÈGLES MÉTIER DÉTAILLÉES

Cette section formalise les règles que l'application devra respecter indépendamment de l'interface utilisée. Elles serviront de référence pour le backend, la base MySQL, la base SQLite, les tests et les traitements de l'IA.

| Référence | Règle |
| :--- | :--- |
| **RM-01 — Isolation des utilisateurs** | Chaque donnée métier (objectif, programme, tâche, bilan, recommandation, disponibilité) doit être rattachée à un utilisateur propriétaire. Les opérations de lecture et de modification doivent vérifier ce propriétaire. |
| **RM-02 — Objectif et programme** | Un objectif exprime un résultat souhaité. Un programme représente un plan d'actions destiné à contribuer à cet objectif. Un objectif peut faire l'objet de plusieurs versions successives de programme au fil du temps. |
| **RM-03 — Programme actif unique** | Pour un objectif donné, une seule version de programme peut être au statut `actif` à un instant donné. Les autres versions sont soit en `proposition`, `archive` (remplacée) ou `refuse`. |
| **RM-04 — Validation IA** | Un programme ou réajustement généré par l'IA reste à l'état `proposition` tant que l'utilisateur ne l'a pas explicitement validé. |
| **RM-05 — Traçabilité** | La source d'une tâche ou d'un programme doit être identifiable : `manuelle`, `generation_ia` ou `reajustement_ia`. |
| **RM-06 — Tâches et rattachement** | Une tâche peut être rattachée à une étape d'un programme, directement à un objectif (sans étape), ou être libre (sans étape ni objectif). Si `id_etape` est renseigné, l'objectif associé doit correspondre exactement à celui du programme parent de l'étape (aucune incohérence entre `id_etape` et `id_objectif` n'est autorisée). |
| **RM-07 — Statuts de tâche** | Une tâche possède un statut courant parmi les valeurs définies (`a_faire`, `en_cours`, `terminee`, `partiellement_realisee`, `non_realisee`, `remplacee`). Tout changement de statut doit être daté dans l'historique et, si nécessaire, accompagné d'un commentaire. |
| **RM-08 — Bilan quotidien** | Un bilan quotidien appartient à un utilisateur et concerne une date unique donnée. Il regroupe les évaluations figées des tâches prévues pour cette journée. |
| **RM-09 — Absence de bilan** | L'absence de bilan ne modifie pas automatiquement le statut des tâches. |
| **RM-10 — Report de tâche** | Le report est une action datée qui conserve l'ancienne et la nouvelle date prévue dans `HISTORIQUE_TACHE` et enregistre l'évaluation `reportee` dans le bilan du jour initial si un bilan est effectué. La tâche passe ensuite au statut `a_faire` à la nouvelle date sans effacer l'historique antérieur. |
| **RM-11 — Périmètre du calcul de productivité** | Le taux de réalisation est calculé exclusivement sur les évaluations clôturées de la période (`terminee`, `partiellement_realisee`, `non_realisee`). Les tâches restées `a_faire`, `en_cours`, non évaluées ou `remplacee` sont exclues du dénominateur du taux de réalisation. Les tâches `reportee` lors d'un bilan sont comptabilisées dans un compteur et un taux de report distincts afin de mesurer le glissement sans fausser l'évaluation finale de réussite. |
| **RM-12 — Pondération indicative** | Sur les évaluations clôturées : `terminee` vaut `1`, `partiellement_realisee` vaut `0,5` et `non_realisee` vaut `0`. Le taux pondéré est : `(terminées + 0,5 × partielles) / (terminées + partielles + non réalisées) × 100`. |
| **RM-13 — Progression d'objectif** | La progression d'un objectif ne doit pas être assimilée automatiquement au taux de réalisation des tâches. Une méthode de calcul spécifique est définie selon le type d'objectif (progression pondérée des étapes validées ou saisie/validation manuelle d'avancement). |
| **RM-14 — Recommandations IA** | Chaque recommandation doit être rattachée à son contexte d'analyse et à l'utilisateur concerné. Elle peut être consultée, acceptée, refusée ou ignorée. |
| **RM-15 — Réajustement et transition des tâches** | Un réajustement accepté crée une nouvelle version `actif` du programme et passe la version précédente au statut `archive`. Les tâches passées déjà évaluées (`terminee`, `partiellement_realisee`, `non_realisee`) et leurs évaluations de bilan restent attachées à l'ancienne version pour préserver l'historique statistique. Les tâches futures non clôturées (`a_faire`, `en_cours`) de l'ancienne version passent au statut `remplacee` (avec lien optionnel `id_tache_origine` vers les nouvelles tâches créées) afin d'éviter tout doublon dans le planning actif. |
| **RM-16 — IA désactivée** | La désactivation de l'IA ne doit pas bloquer la création manuelle, le planning, les bilans, les statistiques locales et les autres fonctions non dépendantes d'un service IA. |
| **RM-17 — Hors connexion** | Les modifications hors connexion sont enregistrées localement dans SQLite avec des identifiants UUID générés côté client et les métadonnées nécessaires à leur synchronisation ultérieure. |
| **RM-18 — Conflits de synchronisation** | En cas de modification concurrente, l'application applique une stratégie explicite de résolution (horodatage serveur/client, numéro de révision et journalisation des conflits sur les entités sensibles comme les bilans ou programmes) et évite l'écrasement silencieux des données. |
| **RM-19 — Sécurité serveur** | L'accès à une donnée doit être autorisé côté serveur, même si l'application mobile dispose déjà d'un verrouillage local. |
| **RM-20 — Confidentialité IA** | Seules les données nécessaires à une requête IA doivent être transmises. L'utilisateur doit être informé des traitements impliquant un service externe. |

### 4.1. Règles de validation des données
- Les dates de fin ne doivent pas précéder les dates de début.
- Une durée estimée doit être strictement positive lorsqu'elle est renseignée.
- Une tâche doit avoir un titre non vide.
- Un objectif doit avoir un intitulé et un propriétaire.
- Les valeurs de statut, priorité, origine et type doivent être contrôlées par des énumérations autorisées.
- Les suppressions de données liées utilisent par défaut une suppression logique (`date_suppression` / soft-delete) ou des règles de conservation afin de préserver l'historique et permettre la synchronisation des suppressions.

### 4.2. Gestion des versions
Les programmes acceptés et réajustés sont versionnés (`numero_version` croissant par objectif). Une version remplacée (`archive`) reste consultable en historique ainsi que ses tâches évaluées, mais ses tâches non clôturées passent à `remplacee` et ne sont plus planifiées, sauf restauration explicite par l'utilisateur.

---

## 5. MODÈLE CONCEPTUEL DE DONNÉES (MCD)

### 5.1. Principes de modélisation
Le MCD consolidé décrit les entités métier, leurs attributs et leurs relations. Il est directement aligné sur un fonctionnement **offline-first** avec synchronisation SQLite ↔ MySQL :
- **Identifiants universels (UUID) :** toutes les entités synchronisées utilisent des UUID générés côté client dès la création locale afin de garantir l'absence de collision avec MySQL lors des créations hors ligne.
- **Métadonnées de synchronisation :** chaque entité métier synchronisable embarque `date_creation`, `date_modification` (`updated_at`), `date_suppression` (`deleted_at`, nullable pour le soft-delete) et, côté local SQLite, un indicateur d'état de synchronisation (`etat_sync` : `synchronise`, `en_attente_creation`, `en_attente_maj`, `conflit`).

### 5.2. Entités principales

| Entité | Attributs principaux |
| :--- | :--- |
| **UTILISATEUR** | `id_utilisateur` (UUID) ; `nom` ; `prénom` ; `email` (nullable en mode purement local) ; `mot_de_passe_hash` (nullable en mode purement local) ; `mode_compte` (`local` \| `distant`) ; `date_creation` ; `date_modification` ; `statut_compte` |
| **PREFERENCE** | `id_preference` (UUID) ; `id_utilisateur` ; `theme` ; `premier_jour_semaine` ; `format_heure` ; `heure_bilan` ; `delai_verrouillage` ; `ia_active` ; `notif_taches_actives` ; `notif_bilan_active` ; `notif_alertes_actives` ; `masquer_contenu_notif` ; `date_modification` |
| **DISPONIBILITE_HABITUELLE** | `id_disponibilite` (UUID) ; `id_utilisateur` ; `jour_semaine` (1..7) ; `heure_debut` ; `heure_fin` ; `actif` ; `date_modification` ; `date_suppression` |
| **OBJECTIF** | `id_objectif` (UUID) ; `id_utilisateur` ; `titre` ; `description` ; `categorie` ; `type_periode` ; `date_debut` ; `date_echeance` ; `priorite` ; `resultat_attendu` ; `mode_progression` ; `progression_pourcent` ; `statut` ; `date_creation` ; `date_modification` ; `date_suppression` |
| **PROGRAMME** | `id_programme` (UUID) ; `id_objectif` ; `id_recommandation` (facultatif) ; `id_conversation` (facultatif) ; `numero_version` ; `origine` (`manuelle` \| `generation_ia` \| `reajustement_ia`) ; `statut` (`proposition` \| `actif` \| `archive` \| `refuse`) ; `date_creation` ; `date_validation` ; `valide_par_utilisateur` ; `date_modification` ; `date_suppression` |
| **ETAPE** | `id_etape` (UUID) ; `id_programme` ; `titre` ; `description` ; `ordre` ; `date_debut_prevue` ; `date_fin_prevue` ; `statut` ; `date_modification` ; `date_suppression` |
| **TACHE** | `id_tache` (UUID) ; `id_utilisateur` ; `id_etape` (facultatif) ; `id_objectif` (facultatif, cohérent avec l'étape si `id_etape` non nul) ; `id_tache_origine` (facultatif, pour traçabilité lors d'un réajustement) ; `titre` ; `description` ; `date_prevue` ; `heure_debut` ; `duree_estimee` ; `priorite` ; `statut` (`a_faire` \| `en_cours` \| `terminee` \| `partiellement_realisee` \| `non_realisee` \| `remplacee`) ; `origine` ; `nb_reports` ; `date_creation` ; `date_modification` ; `date_suppression` |
| **HISTORIQUE_TACHE** | `id_historique` (UUID) ; `id_tache` ; `type_evenement` (`changement_statut` \| `report` \| `replanification`) ; `ancien_statut` ; `nouveau_statut` ; `ancienne_date_prevue` (facultatif) ; `nouvelle_date_prevue` (facultatif) ; `ancienne_heure_debut` (facultatif) ; `nouvelle_heure_debut` (facultatif) ; `date_modification` ; `commentaire` |
| **BILAN** | `id_bilan` (UUID) ; `id_utilisateur` ; `date_bilan` (unique par utilisateur) ; `commentaire_general` ; `date_validation` ; `statut_bilan` ; `date_modification` ; `date_suppression` |
| **EVALUATION_BILAN** | `id_evaluation` (UUID) ; `id_bilan` ; `id_tache` ; `statut_evalue` (`terminee` \| `partiellement_realisee` \| `non_realisee` \| `reportee`) ; `commentaire` ; `date_evaluation` ; `date_modification` |
| **RECOMMANDATION_IA** | `id_recommandation` (UUID) ; `id_utilisateur` ; `id_objectif` (facultatif) ; `type_recommandation` ; `contenu` ; `date_generation` ; `statut_recommandation` (`en_attente` \| `acceptee` \| `refusee` \| `ignoree`) ; `contexte_analyse` ; `date_modification` |
| **CONVERSATION_IA** | `id_conversation` (UUID) ; `id_utilisateur` ; `date_creation` ; `titre` ; `date_modification` ; `date_suppression` |
| **MESSAGE_IA** | `id_message` (UUID) ; `id_conversation` ; `role` ; `contenu` ; `date_envoi` ; `metadonnees` |
| **NOTIFICATION** | `id_notification` (UUID) ; `id_utilisateur` ; `categorie` (`tache` \| `bilan` \| `alerte`) ; `contenu` ; `date_programmee` ; `date_envoi` ; `statut` |
| **SYNCHRONISATION** | `id_operation` (UUID) ; `id_utilisateur` ; `type_entite` ; `id_entite` (UUID) ; `type_action` (`creation` \| `modification` \| `suppression`) ; `date_operation` ; `statut` ; `details_erreur` |

### 5.3. Associations et cardinalités

| Association | Cardinalités |
| :--- | :--- |
| `UTILISATEUR` — possède — `OBJECTIF` | 1 utilisateur possède 0 à N objectifs ; 1 objectif appartient à 1 utilisateur. |
| `UTILISATEUR` — définit — `PREFERENCE` | 1 utilisateur possède 1 ensemble de préférences ; 1 préférence appartient à 1 utilisateur. |
| `UTILISATEUR` — déclare — `DISPONIBILITE_HABITUELLE` | 1 utilisateur déclare 0 à N plages de disponibilité ; 1 plage appartient à 1 utilisateur. |
| `OBJECTIF` — fait l'objet de — `PROGRAMME` | 1 objectif possède 0 à N versions de programme (dont au plus 1 active) ; 1 programme concerne 1 objectif. |
| `RECOMMANDATION_IA` — propose — `PROGRAMME` | 1 recommandation peut donner lieu à 0 ou 1 programme ; 1 programme peut être issu de 0 ou 1 recommandation. |
| `PROGRAMME` — se compose de — `ETAPE` | 1 programme comprend 0 à N étapes ; 1 étape appartient à 1 programme. |
| `ETAPE` — regroupe — `TACHE` | 1 étape regroupe 0 à N tâches ; une tâche peut appartenir à 0 ou 1 étape. |
| `OBJECTIF` — regroupe directement — `TACHE` | 1 objectif peut regrouper 0 à N tâches ; une tâche peut être liée à 0 ou 1 objectif. |
| `UTILISATEUR` — crée — `TACHE` | 1 utilisateur crée 0 à N tâches ; 1 tâche appartient à 1 utilisateur. |
| `TACHE` — possède — `HISTORIQUE_TACHE` | 1 tâche possède 0 à N entrées d'historique ; 1 entrée concerne 1 tâche. |
| `UTILISATEUR` — effectue — `BILAN` | 1 utilisateur effectue 0 à N bilans ; 1 bilan appartient à 1 utilisateur. |
| `BILAN` — contient — `EVALUATION_BILAN` | 1 bilan contient 0 à N évaluations ; 1 évaluation appartient à 1 bilan. |
| `TACHE` — est évaluée dans — `EVALUATION_BILAN` | 1 tâche peut apparaître dans 0 à N évaluations ; 1 évaluation concerne 1 tâche. |
| `UTILISATEUR` — reçoit — `RECOMMANDATION_IA` | 1 utilisateur reçoit 0 à N recommandations ; 1 recommandation appartient à 1 utilisateur. |
| `UTILISATEUR` — ouvre — `CONVERSATION_IA` | 1 utilisateur possède 0 à N conversations ; 1 conversation appartient à 1 utilisateur. |
| `CONVERSATION_IA` — contient — `MESSAGE_IA` | 1 conversation contient 0 à N messages ; 1 message appartient à 1 conversation. |
| `UTILISATEUR` — reçoit — `NOTIFICATION` | 1 utilisateur reçoit 0 à N notifications ; 1 notification appartient à 1 utilisateur. |
| `UTILISATEUR` — synchronise — `SYNCHRONISATION` | 1 utilisateur possède 0 à N opérations de synchronisation ; 1 opération appartient à 1 utilisateur. |

### 5.4. Représentation textuelle simplifiée
```text
UTILISATEUR 1 ─── 1 PREFERENCE
UTILISATEUR 1 ─── N DISPONIBILITE_HABITUELLE
UTILISATEUR 1 ─── N OBJECTIF 1 ─── N PROGRAMME 1 ─── N ETAPE 1 ─── N TACHE
UTILISATEUR 1 ─── N TACHE (et OBJECTIF 1 ─── N TACHE optionnel)
TACHE       1 ─── N HISTORIQUE_TACHE
UTILISATEUR 1 ─── N BILAN 1 ─── N EVALUATION_BILAN N ─── 1 TACHE
UTILISATEUR 1 ─── N RECOMMANDATION_IA 1 ─── 0..1 PROGRAMME
UTILISATEUR 1 ─── N CONVERSATION_IA 1 ─── N MESSAGE_IA
UTILISATEUR 1 ─── N NOTIFICATION
UTILISATEUR 1 ─── N SYNCHRONISATION
```

### 5.5. Points de conception tranchés (v1.1) et points restants à détailler en conception fine
*Points tranchés en v1.1 :*
- **Un programme actif par objectif :** un objectif n'a qu'un seul programme `actif` à un instant donné, décliné en versions successives (`numero_version`).
- **Rattachement tâche / objectif :** une tâche est liée à un seul objectif principal (via son étape, ou directement si sans étape), ou libre. Le besoin de relation plusieurs-à-plusieurs reste écarté du périmètre v1.
- **Identifiants et synchronisation :** utilisation exclusive d'UUID générés côté client (`CHAR(36)` / `TEXT`) pour éviter tout conflit hors ligne.

*Points à détailler lors de la conception physique / API :*
- Préciser les règles de récurrence des tâches répétitives (modèle de gabarit vs génération d'instances).
- Définir les formules exactes de calcul de `mode_progression` selon les catégories d'objectifs (étapes vs manuel vs jalons).
- Déterminer la durée de conservation des messages IA et la politique d'archivage à froid / purge définitive des suppressions logiques.

### 5.6. Orientation vers le modèle logique MySQL
La base de données distante retenue pour le projet sera MySQL avec le moteur **InnoDB** pour la gestion des transactions et des clés étrangères.
- **Clés primaires :** identifiants uniques **UUID** (`CHAR(36)` ou `BINARY(16)`).
- **Clés étrangères :** garantir les relations entre utilisateurs, objectifs, programmes, étapes, tâches et bilans.
- **Index :** prévoir des index sur `id_utilisateur`, `date_prevue`, `date_bilan`, `statut`, `date_modification` et les clés étrangères fréquemment consultées.
- **Contraintes :** `NOT NULL`, `UNIQUE` (notamment sur `UTILISATEUR(email)` lorsque non nul, `BILAN(id_utilisateur, date_bilan)`, et unicité fonctionnelle d'un programme `actif` par objectif), `CHECK` sur les énumérations et durées positives.
- **Transactions :** utiliser les transactions pour les opérations multi-tables (validation de programme, réajustement de programme avec passage en `remplacee`, validation de bilan, lots de synchronisation).
- **Sécurité :** stocker uniquement des mots de passe hachés (Argon2 / bcrypt) et ne jamais enregistrer les secrets d'API IA dans la base accessible au client.

SQLite assure le stockage local sur le téléphone, et MySQL la base distante centrale. Une couche de synchronisation asynchrone bidirectionnelle assure la cohérence entre les deux bases.

---

## 6. EXIGENCES NON FONCTIONNELLES

### 6.1. Ergonomie
L'interface devra être moderne, intuitive, accessible et cohérente. Les actions courantes devront être simples à réaliser et les informations importantes clairement présentées.

### 6.2. Performance
- Démarrage et navigation fluides.
- Accès rapide aux données locales SQLite.
- Calculs statistiques efficaces.
- Synchronisation exécutée en arrière-plan sans bloquer les interactions de l'utilisateur.

### 6.3. Fonctionnement hors connexion
- Consulter objectifs, tâches, planning, bilans et historique stockés localement.
- Créer et modifier les données essentielles localement (y compris en mode local initial avant création de compte).
- Calculer les statistiques à partir des données disponibles localement.
- Programmer les notifications locales.
- Signaler clairement les fonctions nécessitant Internet, notamment les appels à l'IA distante et la synchronisation.

### 6.4. Sécurité et confidentialité
- Authentification sécurisée (JWT / jetons de rafraîchissement) et contrôle des autorisations côté serveur.
- Protection des données locales (stockage sécurisé des jetons via `SecureStore` / Keystore Android) et des échanges réseau (HTTPS).
- Verrouillage local par PIN et biométrie prise en charge par le système.
- Limitation stricte des données transmises à l'IA (`RM-20`).
- Possibilité d'exporter ou supprimer les données selon les règles définies.

### 6.5. Évolutivité
L'architecture devra permettre l'ajout de nouvelles fonctionnalités, de nouveaux modèles d'IA, de nouveaux indicateurs et, à terme, d'autres plateformes (iOS, web).

---

## 7. ARCHITECTURE TECHNIQUE ENVISAGÉE

| Composant | Technologie retenue / envisagée | Rôle |
| :--- | :--- | :--- |
| **Application mobile** | React Native, Expo, TypeScript | Interface Android, logique locale et mode hors connexion |
| **Backend** | Python, FastAPI | API REST, authentification, règles métier, synchronisation et orchestration IA |
| **Base distante** | MySQL (InnoDB) | Stockage central des comptes et données synchronisées |
| **Base locale** | SQLite | Stockage local hors connexion et file d'attente de synchronisation |
| **Intelligence artificielle** | API d'un modèle de langage (appelée uniquement depuis FastAPI) | Compréhension, génération de programmes, analyse et recommandations |
| **Notifications** | Notifications locales Expo ; notifications distantes si nécessaires | Rappels par catégorie et alertes |
| **Sécurité** | HTTPS, Argon2/bcrypt, JWT, stockage sécurisé des jetons | Protection des accès et des données |

### 7.1. Rôle du backend
- Gérer les comptes, les sessions et la récupération d'accès.
- Appliquer les règles métier et vérifier les autorisations (`RM-01`, `RM-19`).
- Accéder à MySQL.
- Fournir les API à l'application mobile.
- Orchestrer les appels aux services d'IA sans exposer les clés API au client (`RM-20`).
- Gérer la synchronisation et la résolution des conflits (`RM-18`).

### 7.2. Rôle de l'intelligence artificielle
L'IA est utilisée pour comprendre les demandes en langage naturel, proposer des programmes structurés, analyser les bilans et formuler des recommandations ou réajustements. Les calculs déterministes, les contrôles de dates, les règles d'accès et la validation des données restent gérés par le code métier.

### 7.3. Synchronisation
Les opérations réalisées hors connexion sont enregistrées localement dans SQLite avec un UUID stable, une date de modification (`date_modification`) et un état/journal de synchronisation (`SYNCHRONISATION`). Au retour de la connexion, le client pousse ses changements puis récupère les mises à jour serveur depuis son dernier marqueur temporel. Une stratégie explicite de résolution des conflits (ex. : comparaison d'horodatages + préservation/arbitrage sur les conflits de bilans ou de programmes actifs) garantit l'absence de perte silencieuse.

---

## 8. ORGANISATION GÉNÉRALE ET PARCOURS UTILISATEURS

### 8.1. Sections principales

| Section | Fonction principale |
| :--- | :--- |
| **Accueil** | Résumé de la journée, tâches prioritaires et objectifs en cours |
| **Mes objectifs** | Création, consultation et suivi des objectifs et de leurs programmes |
| **Planning** | Organisation et visualisation des tâches (jour, semaine, mois) |
| **Mes bilans** | Évaluations quotidiennes et consultation des bilans périodiques |
| **Statistiques** | Graphiques, taux pondéré, taux de report et progression des objectifs |
| **Assistant IA** | Discussion et accompagnement intelligent |
| **Paramètres** | Personnalisation, disponibilités, compte, synchro et sécurité |
| **Aide et assistance** | Guide, FAQ, signalement et contact |

### 8.2. Parcours : première utilisation
1. Installation et ouverture de l'application.
2. Création/connexion d'un compte distant **ou** démarrage immédiat en espace local (associé à un `id_utilisateur` local de type `local`, migrable ultérieurement vers un compte distant).
3. Configuration du verrouillage (PIN / biométrie + sauvegarde des codes de secours le cas échéant) et des préférences / disponibilités.
4. Présentation guidée des fonctions principales.
5. Accès à l'accueil.

### 8.3. Parcours : création d'un objectif avec l'IA
1. L'utilisateur décrit son ambition.
2. L'IA analyse la demande (en tenant compte des disponibilités enregistrées) et demande des précisions si nécessaire.
3. L'IA propose un programme structuré au statut `proposition`.
4. L'utilisateur examine et modifie la proposition.
5. L'utilisateur valide le programme (statut `actif`).
6. Les tâches validées sont intégrées au planning.

### 8.4. Parcours : bilan quotidien
1. L'utilisateur reçoit le rappel à l'heure configurée (si cette catégorie est activée).
2. Il consulte les tâches du jour et leurs derniers statuts.
3. Il évalue chaque tâche (`terminée`, `partiellement réalisée`, `non réalisée`) ou choisit de la reporter à une nouvelle date (`EVALUATION_BILAN` = `reportee`, trace dans `HISTORIQUE_TACHE`, nouvelle date sur la tâche remise à `a_faire`), et ajoute des commentaires.
4. Il valide le bilan.
5. L'application enregistre le bilan et peut solliciter l'IA (si activée et en ligne) pour une analyse.

### 8.5. Parcours : réajustement
1. L'application identifie un écart ou l'utilisateur demande un réajustement.
2. L'IA analyse les tâches restantes, les bilans et les disponibilités actualisées.
3. Elle propose un programme révisé (`proposition`).
4. L'utilisateur accepte, modifie ou refuse la proposition.
5. En cas d'acceptation, la nouvelle version devient `actif`, l'ancienne passe à `archive`, les tâches clôturées restent dans l'historique et les tâches futures non clôturées passent à `remplacee` (`RM-15`).

---

## 9. PHASES DE DÉVELOPPEMENT (REORDONNANCÉES POUR COHÉRENCE ARCHITECTURALE)

| Phase | Contenu |
| :--- | :--- |
| **Phase 1 — Socle mobile manuel (hors connexion)** | Application React Native / Expo, base locale SQLite avec UUID et métadonnées de sync, espace local initial, gestion manuelle des objectifs/programmes/étapes/tâches/reports, planning, bilans, statistiques de base, notifications locales par catégorie, disponibilités et verrouillage PIN/biométrie. |
| **Phase 2 — Backend FastAPI, MySQL et synchronisation** | Socle backend Python/FastAPI, schéma physique MySQL (InnoDB), authentification distante sécurisée, migration espace local → compte distant, API CRUD sécurisées (RM-01/RM-19) et synchronisation bidirectionnelle SQLite ↔ MySQL avec résolution de conflits. |
| **Phase 3 — Première intégration IA (via FastAPI)** | Orchestration sécurisée du LLM côté backend FastAPI (aucune clé sur le client), compréhension des objectifs, génération de programmes au statut `proposition`, validation/modification utilisateur et assistant conversationnel IA. |
| **Phase 4 — Analyse intelligente et réajustement** | Analyse des bilans et des reports, recommandations personnalisées (`RECOMMANDATION_IA`), détection des écarts, réajustement versionné avec transition propre des tâches (`RM-15`) et historique des propositions acceptées/refusées. |
| **Phase 5 — Tests finaux, durcissement et déploiement** | Tests fonctionnels, tests de sécurité et d'isolation, tests de synchronisation/conflits et mode hors connexion, optimisation des performances, génération de l'APK Android et documentation finale. |

---

## 10. CRITÈRES DE VALIDATION DU PROJET
- Un utilisateur peut créer et gérer ses objectifs manuellement.
- Il peut créer, modifier, supprimer et reporter des tâches sans perte d'historique de date ni de statut.
- Il peut consulter son planning et ses bilans.
- Il peut générer un programme avec l'IA (via le backend sécurisé), le modifier et le valider.
- Les programmes acceptés, refusés et leurs versions successives sont conservés, avec un seul programme actif par objectif.
- Les calculs de productivité (taux pondéré sur évaluations clôturées + taux de report distinct) respectent les règles définies.
- Les recommandations sont contextualisées et consultables.
- Les réajustements ne sont appliqués qu'après validation et gèrent proprement la transition des tâches restantes.
- L'application reste utilisable pour les fonctions essentielles sans IA et hors connexion.
- La synchronisation SQLite ↔ MySQL fonctionne sans collision d'identifiants ni perte silencieuse de données.
- Les données d'un utilisateur ne sont pas accessibles à un autre utilisateur.
- Le verrouillage, la récupération d'accès et les protections de données sont opérationnels.
- Les paramètres (incluant disponibilités et notifications par catégorie) et la rubrique d'aide sont disponibles.
- Un APK Android installable est produit et testé.

---

## 11. LIVRABLES ATTENDUS
- Code source de l'application mobile (React Native / Expo / TypeScript).
- Code source du backend FastAPI.
- Scripts SQL de création et de migration de la base MySQL.
- Schéma de la base locale SQLite et mécanisme de synchronisation.
- Modèle conceptuel et modèle logique de données validés.
- Documentation technique et documentation d'installation.
- Documentation d'utilisation.
- Rapport de tests et liste des anomalies corrigées.
- Fichier APK Android.

---

## 12. CONCLUSION
Le projet vise à proposer un outil complet d'accompagnement dans la réalisation des objectifs personnels et professionnels. Au-delà d'une simple liste de tâches, l'application associera planification manuelle, assistance par intelligence artificielle, analyse des résultats et réajustement des programmes.

L'utilisateur restera maître de ses décisions et pourra utiliser l'application même sans assistance IA pour les fonctions essentielles. La protection des données, le fonctionnement hors connexion basé sur SQLite + UUID et la synchronisation contrôlée avec MySQL via FastAPI sont intégrés dès la conception.

> « Vous définissez vos ambitions. L'application vous aide à déterminer les étapes pour les atteindre, suit vos progrès et vous accompagne pour améliorer continuellement votre organisation. »

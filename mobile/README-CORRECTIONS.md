# Moncap Mobile — révision complète

Cette archive combine les corrections d’interface et de fonctionnement demandées précédemment avec le logo choisi.

## Modifications intégrées
- Respect de la barre d’état Android et des zones d’affichage, avec transitions douces entre les pages.
- Formulaires d’objectifs : validation, enregistrement avec gestion d’erreur et confirmation.
- Planning : validation des heures/durées, ajout des tâches, suppression avec confirmation et actions de cartes séparées.
- Bilans : historique avec chargement explicite et récupération de 100 bilans récents.
- Assistant : accès à l’écran sans compte distant obligatoire ni redirection automatique vers les réglages ; les fonctions IA en ligne indiquent clairement la nécessité d’un compte.
- Réglages réorganisés en rubriques simples : profil, compte et sauvegarde (facultatifs), notifications, apparence et assistant, confidentialité et verrouillage, disponibilités, aide.
- Nettoyage des libellés techniques et des numéros de cahier des charges dans les textes visibles.
- Logo Moncap appliqué à l’icône Android, à l’écran de démarrage et à l’écran de verrouillage local.

## Vérifications
Vérifications réalisées sur cette révision : `npm run typecheck` réussi, `npm test` : 12/12 tests réussis, configuration Expo valide et `expo export --platform android` réussi. L’export confirme que le bundle Android est compilable. Il ne remplace pas un test visuel et interactif sur émulateur ou téléphone, qui reste à effectuer.

## Installation
1. Fais une copie de ton dossier `mobile` actuel.
2. Extrais cette archive : elle contient le dossier `mobile`.
3. Ouvre ce dossier dans VS Code puis exécute `npm install`.
4. Exécute `npm run typecheck`, puis `npm test`.
5. Lance `npx expo start -c`, démarre l’émulateur Android et appuie sur `a`.
6. Pour que l’icône et l’écran de démarrage natifs soient actualisés sur le téléphone, reconstruis l’APK avec ton profil EAS preview.

Le dossier `node_modules`, `.expo`, `dist` et tout fichier `.env` sont exclus de l’archive.

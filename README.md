[English version](README.en.md)

# ChatGPT Archive

Extension de navigateur pour archiver ses conversations ChatGPT et les exporter.

## Fonctionnalités

Le projet est découpé en modules, chacun dans son fichier :

- `collector.js` : collecte des conversations.
- `history.js` : gestion de l'historique.
- `media.js` : gestion des médias associés aux conversations.
- `export.js` : export des conversations archivées (le dossier de livraison est nommé `ChatGPT-Archive-PDF`, l'export cible donc le format PDF).
- `background.js` : script d'arrière-plan de l'extension.
- `popup.html` et `popup.js` : interface affichée au clic sur l'icône de l'extension.
- `vendor/marked.umd.js` : bibliothèque [marked](https://github.com/markedjs/marked) (licence dans `vendor/marked-LICENSE.md`), utilisée pour traiter le Markdown.
- `tests/` : tests automatisés des modules de collecte, d'historique et de médias.

## Installation

Le dépôt contient une extension de navigateur (présence d'un `manifest.json`). Il n'y a pas de compilation.

1. Télécharger ou cloner le dépôt.
2. Ouvrir la page de gestion des extensions du navigateur (par exemple `chrome://extensions` sur un navigateur basé sur Chromium).
3. Activer le mode développeur.
4. Choisir « Charger l'extension non empaquetée » et sélectionner le dossier `chatgpt-archive`.

Le dossier `ChatGPT-Archive-PDF-v1.5.4` contient une copie de `chatgpt-archive` telle que livrée pour la version 1.5.4.

## Utilisation

1. Cliquer sur l'icône de l'extension dans la barre d'outils du navigateur pour ouvrir la fenêtre (popup).
2. Utiliser les actions proposées dans cette fenêtre pour collecter les conversations puis les exporter.

Des indications complémentaires figurent dans `chatgpt-archive/LISEZ-MOI.txt`.

Pour lancer les tests avec Node.js, depuis le dossier `chatgpt-archive` :

```
node tests/collector.test.cjs
node tests/history.test.cjs
node tests/history-v15.test.cjs
node tests/media.test.cjs
```

## Configuration

Une valeur est à remplacer par l'utilisateur :

| Valeur | Rôle |
|---|---|
| `VOTRE_ACCESSTOKEN` | Remplacer par votre propre jeton d'accès |

Ce jeton est personnel : ne le publiez pas et ne le partagez pas.

## Structure du projet

```
chatgpt-archive/
  manifest.json      déclaration de l'extension
  background.js      script d'arrière-plan
  collector.js       collecte
  history.js         historique
  media.js           médias
  export.js          export
  popup.html         interface
  popup.js           logique de l'interface
  vendor/            bibliothèque marked
  tests/             tests Node.js
  LISEZ-MOI.txt      notice
```

## Licence

MIT.

## Auteur

Yann PHILIPPE - FLOWIM

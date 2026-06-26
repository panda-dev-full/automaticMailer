# MailAuto

**MailAuto** est une application de campagnes email automatiques avec panel d'administration. Créez des templates HTML, joignez des fichiers (locaux ou Google Drive), lancez des envois en masse et suivez chaque message en temps réel.

![Node.js](https://img.shields.io/badge/Node.js-20+-339933?style=flat-square&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-SQLite-2D3748?style=flat-square&logo=prisma&logoColor=white)
![License](https://img.shields.io/badge/License-ISC-blue?style=flat-square)

---

## Fonctionnalités

| Fonction | Description |
|----------|-------------|
| **Templates** | Créer, modifier et supprimer des modèles HTML |
| **Pièces jointes** | Fichiers locaux (multi-sélection) ou import Google Drive |
| **Campagnes** | Envoi en masse à une liste de destinataires |
| **File d'attente** | Worker automatique avec statuts `SENT` / `PENDING` / `FAILED` |
| **Gmail SMTP** | Connexion via mot de passe d'application Google |
| **Panel admin** | Interface web moderne (Tailwind) avec logs et statistiques |

---

## Prérequis

- **Node.js** 18 ou supérieur
- **npm**
- Un compte **Gmail** avec [mot de passe d'application](https://myaccount.google.com/apppasswords)
- *(Optionnel)* Projet **Google Cloud** pour le Google Drive Picker

---

## Installation rapide

```bash
# 1. Cloner le dépôt
git clone https://github.com/panda-dev-full/automaticMailer.git
cd automaticMailer/src

# 2. Installer les dépendances
npm install

# 3. Configurer l'environnement
copy .env.example .env
# Éditez .env avec vos valeurs (voir ci-dessous)

# 4. Initialiser la base de données
npx prisma migrate dev
npx prisma generate

# 5. Démarrer le serveur
npm start
```

Sous Windows, vous pouvez aussi double-cliquer sur `start.bat` à la racine du projet.

Ouvrez ensuite **http://localhost:5000** dans votre navigateur.

---

## Configuration (`.env`)

Copiez `src/.env.example` vers `src/.env` et renseignez les variables :

### Serveur & authentification

| Variable | Description | Exemple |
|----------|-------------|---------|
| `PORT` | Port du serveur | `5000` |
| `DATABASE_URL` | Chemin SQLite Prisma | `file:./prisma/dev.db` |
| `SESSION_SECRET` | Clé secrète des sessions (changez-la !) | chaîne aléatoire longue |
| `ADMIN_EMAIL` | Email du compte admin | `admin@mailauto.local` |
| `ADMIN_PASSWORD` | Mot de passe admin | `admin123` |

> Au premier démarrage, le compte admin est créé automatiquement s'il n'existe pas.

### Gmail (obligatoire pour envoyer)

| Variable | Description |
|----------|-------------|
| `GMAIL_USER` | Votre adresse Gmail |
| `GMAIL_PASS` | [Mot de passe d'application](https://myaccount.google.com/apppasswords) (16 caractères) |

> Avec la double authentification activée, le mot de passe Google habituel **ne fonctionne pas**. Utilisez un mot de passe d'application.

Vous pouvez aussi configurer Gmail directement depuis le panel (section **Connexion Gmail**), sans passer par le `.env`.

### Google Drive (optionnel)

| Variable | Description |
|----------|-------------|
| `GOOGLE_CLIENT_ID` | Identifiant OAuth 2.0 (Application Web) |
| `GOOGLE_API_KEY` | Clé API Google |
| `GOOGLE_APP_ID` | Numéro de projet Google Cloud |
| `GOOGLE_DRIVE_FOLDER_ID` | ID ou URL du dossier Drive à ouvrir dans le picker |

#### Configurer Google Drive Picker

1. Allez sur [Google Cloud Console](https://console.cloud.google.com/)
2. Activez **Google Drive API** et **Google Picker API**
3. Créez un **identifiant OAuth 2.0** (type *Application Web*)
   - Origines JavaScript autorisées : `http://localhost:5000`
4. Créez une **clé API**
   - Restrictions HTTP : `http://localhost:5000/*`
5. **Écran de consentement OAuth** → section **Utilisateurs test** → ajoutez votre Gmail  
   *(obligatoire tant que l'app est en mode « Test »)*
6. Renseignez les variables dans `.env` et redémarrez le serveur

#### Dossier Drive dédié

Pour ouvrir le picker directement dans un dossier de pièces jointes :

```env
GOOGLE_DRIVE_FOLDER_ID="https://drive.google.com/drive/folders/VOTRE_ID_ICI"
```

---

## Utilisation

### 1. Connexion

1. Ouvrez `http://localhost:5000`
2. Connectez-vous avec `ADMIN_EMAIL` / `ADMIN_PASSWORD`

### 2. Connecter Gmail

Dans la section **Connexion Gmail** :

1. Saisissez votre adresse Gmail
2. Collez votre mot de passe d'application
3. Cliquez **Connecter Gmail** puis **Tester la connexion**

### 3. Créer un template

1. Renseignez le **sujet** et le **contenu HTML**
2. Ajoutez des pièces jointes si besoin :
   - **+ Fichiers locaux** — sélection multiple, ajout progressif
   - **+ Google Drive** — cochez les fichiers, puis cliquez **Sélectionner**
3. Cliquez **Enregistrer le template**

Les templates existants peuvent être **modifiés** ou **supprimés** depuis la liste en bas de section.

### 4. Lancer une campagne

1. Choisissez un **template**
2. Saisissez les destinataires séparés par des virgules  
   `alice@exemple.com, bob@exemple.com`
3. *(Optionnel)* Ajoutez des pièces jointes supplémentaires
4. Cliquez **Lancer la campagne**

Les emails sont placés dans la file d'attente et envoyés automatiquement par le worker (toutes les 30 secondes).

### 5. Suivre les envois

La section **Statistiques & Logs** affiche en temps réel :

| Statut | Signification |
|--------|---------------|
| `PENDING` | En attente d'envoi |
| `SENT` | Envoyé avec succès |
| `FAILED` | Échec (détail dans la colonne Erreur) |

---

## Limites importantes

### Gmail

| Limite | Valeur |
|--------|--------|
| Taille max d'un message | **25 Mo** (Gmail) |
| Pièces jointes recommandées | **18 Mo max** au total |
| Taille max par fichier | **10 Mo** |
| Nombre max de fichiers | **25** |

> Si vous dépassez ces limites, Gmail renverra l'erreur `552-5.3.4 message size limits`. Compressez vos PDF ou utilisez un lien de partage à la place.

---

## Structure du projet

```
automaticMailer/
├── start.bat              # Lancement Windows
├── README.md
└── src/
    ├── server.js          # API Express
    ├── mailer.js          # Worker Nodemailer + file d'attente
    ├── auth.js            # Authentification session
    ├── attachments.js     # Upload & validation des PJ
    ├── drive.js           # Import Google Drive
    ├── prisma/
    │   ├── schema.prisma  # Modèles de données
    │   └── migrations/
    ├── public/
    │   ├── index.html     # Panel admin
    │   └── login.html     # Page de connexion
    ├── uploads/             # Fichiers uploadés (ignoré par git)
    └── .env                 # Configuration locale (ignoré par git)
```

---

## Dépannage

<details>
<summary><strong>Le bouton Google Drive ne fonctionne pas</strong></summary>

- Vérifiez `GOOGLE_CLIENT_ID` et `GOOGLE_API_KEY` dans `.env`
- Redémarrez le serveur après modification du `.env`
- Ajoutez votre Gmail comme **utilisateur test** dans Google Cloud Console
- Rechargez la page avec **Ctrl+F5**

</details>

<details>
<summary><strong>Écran blanc ou picker mal positionné</strong></summary>

- Rechargez la page (Ctrl+F5)
- Vérifiez que la clé API autorise `http://localhost:5000/*`
- Appuyez sur **Échap** si le voile reste bloqué

</details>

<details>
<summary><strong>Erreur 552 — message trop volumineux</strong></summary>

- Réduisez la taille des pièces jointes (max 18 Mo total)
- Compressez les PDF avant envoi
- Divisez en plusieurs campagnes avec moins de fichiers

</details>

<details>
<summary><strong>autoMailer n'a pas terminé la validation Google</strong></summary>

Votre app OAuth est en mode **Test**. Ajoutez votre adresse Gmail dans :  
Google Cloud Console → APIs et services → Écran de consentement OAuth → **Utilisateurs test**

</details>

<details>
<summary><strong>Port 5000 déjà utilisé</strong></summary>

Arrêtez l'ancienne instance du serveur, ou changez `PORT` dans `.env`.

</details>

---

## Commandes utiles

```bash
cd src

npm start                  # Démarrer le serveur
npx prisma migrate dev     # Appliquer les migrations
npx prisma generate        # Régénérer le client Prisma
npx prisma studio          # Explorer la base SQLite
```

---

## Licence

ISC

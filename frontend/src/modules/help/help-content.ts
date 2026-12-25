/**
 * Contenu du centre d'aide (Admin et caisse POS).
 *
 * Chaque article décrit une page ou une tâche avec les libellés réels de l'interface.
 * `matches` relie l'article aux adresses de l'application : le bouton « Aide » ouvre
 * directement l'article de la page où se trouve l'utilisateur.
 */

export type HelpSpace = "admin" | "pos";

export type HelpTask = {
  title: string;
  steps: string[];
  note?: string;
};

export type HelpFaq = {
  q: string;
  a: string;
};

export type HelpArticle = {
  id: string;
  space: HelpSpace;
  group: string;
  title: string;
  /** À quoi sert la page, en une ou deux phrases. */
  summary: string;
  /** Chemin dans le menu, pour retrouver la page. */
  where?: string;
  /** Adresse de la page décrite (lien « Ouvrir la page »). */
  route?: string;
  /** Débuts d'adresse reconnus pour l'aide contextuelle ; « = » devant exige l'adresse exacte. */
  matches?: string[];
  /** Article affiché seulement si l'utilisateur a au moins une de ces permissions. */
  permissions?: string[];
  tasks: HelpTask[];
  faq?: HelpFaq[];
  keywords?: string[];
};

export const HELP_GROUP_ORDER: Record<HelpSpace, string[]> = {
  admin: [
    "Premiers pas",
    "Catalogue",
    "Stocks",
    "Ventes & caisse",
    "Finance",
    "Rapports",
    "Administration",
  ],
  pos: ["Démarrer", "Vendre", "Après la vente", "Fin de journée", "Stock et confirmations"],
};

export const HELP_ARTICLES: HelpArticle[] = [
  // ─── Admin · Premiers pas ───────────────────────────────────────────────
  {
    id: "admin-orientation",
    space: "admin",
    group: "Premiers pas",
    title: "Se repérer dans l’administration",
    summary:
      "Le menu de gauche regroupe les pages par domaine : Catalogue, Stocks, Ventes & caisse, Finance, Rapports et Administration. Vous ne voyez que les pages autorisées par votre rôle.",
    tasks: [
      {
        title: "Trouver une page rapidement",
        steps: [
          "Cliquez dans le champ « Rechercher une page… » en haut de l’écran, ou appuyez sur Ctrl + K.",
          "Tapez quelques lettres du nom de la page (par exemple « trans » pour Transferts).",
          "Choisissez la page dans la liste avec la souris ou les flèches puis Entrée.",
        ],
      },
      {
        title: "Ouvrir un groupe du menu",
        steps: [
          "Cliquez sur le nom du groupe (par exemple « Stocks ») : ses pages s’affichent dessous.",
          "La page ouverte est surlignée, avec un trait orange à gauche.",
        ],
      },
      {
        title: "Changer l’apparence",
        steps: [
          "Cliquez sur votre nom en haut à droite, puis choisissez un thème (clair, marine, ardoise, sable).",
          "Pour changer la forme du menu ou du tableau de bord : Administration › Présentation.",
        ],
      },
    ],
    faq: [
      {
        q: "Une page dont on m’a parlé n’apparaît pas dans mon menu.",
        a: "Votre rôle ne donne pas accès à cette page. Demandez à un administrateur d’ajouter la permission à votre rôle (Administration › Utilisateurs & Rôles).",
      },
      {
        q: "À quoi sert la cloche en haut à droite ?",
        a: "Elle signale les alertes de stock (sous le seuil, rupture) et les notifications. Cliquez dessus pour les voir.",
      },
    ],
    keywords: ["menu", "navigation", "recherche", "ctrl k", "thème", "perdu"],
  },
  {
    id: "admin-dashboard",
    space: "admin",
    group: "Premiers pas",
    title: "Tableau de bord",
    summary:
      "Vue d’ensemble du jour : chiffre d’affaires encaissé, contribution de chaque boutique, valorisation de l’entrepôt, alertes de stock et sessions de caisse ouvertes.",
    where: "Menu › Vue d’ensemble › Tableau de bord",
    route: "/admin",
    matches: ["=/admin"],
    tasks: [
      {
        title: "Lire les chiffres du jour",
        steps: [
          "Le grand montant est le chiffre d’affaires encaissé, en USD ; sa contre-valeur en CDF est affichée dessous, au taux d’encaissement.",
          "La colonne « Contribution par boutique » classe les boutiques selon leurs ventes.",
          "Les cartes du dessous donnent la valorisation de l’entrepôt, le nombre de boutiques actives, les alertes de stock et les sessions de caisse encore ouvertes.",
        ],
      },
      {
        title: "Traiter une alerte de réapprovisionnement",
        steps: [
          "Repérez le produit dans « Alertes de réapprovisionnement » (stock sous le seuil ou en rupture).",
          "Préparez un transfert depuis l’entrepôt (Stocks › Transferts) ou une réception fournisseur (Stocks › Entrepôt central).",
        ],
      },
    ],
    keywords: ["accueil", "kpi", "chiffre d'affaires", "alertes"],
  },
  {
    id: "account",
    space: "admin",
    group: "Premiers pas",
    title: "Mon compte : mot de passe et double authentification",
    summary:
      "Changez votre mot de passe et protégez votre compte avec un code à 6 chiffres affiché par votre téléphone.",
    where: "Votre nom en haut à droite › Changer le mot de passe / Double authentification",
    route: "/account/two-factor",
    matches: ["/account"],
    tasks: [
      {
        title: "Changer mon mot de passe",
        steps: [
          "Cliquez sur votre nom en haut à droite, puis « Changer le mot de passe ».",
          "Saisissez le mot de passe actuel, puis deux fois le nouveau (10 caractères minimum).",
          "Cliquez sur « Enregistrer » : le nouveau mot de passe remplace immédiatement l’ancien.",
        ],
      },
      {
        title: "Activer la double authentification",
        steps: [
          "Installez sur votre téléphone une application gratuite : Google Authenticator ou Microsoft Authenticator.",
          "Ouvrez « Double authentification » depuis le menu de votre compte, saisissez votre mot de passe, puis « Continuer ».",
          "Dans l’application du téléphone, touchez « Ajouter » puis « Scanner un QR code », et visez le QR code affiché.",
          "Saisissez le code à 6 chiffres affiché par le téléphone, puis « Activer la double authentification ».",
          "Téléchargez ou imprimez les 10 codes de secours, rangez-les hors du téléphone, cochez la case puis « Terminer ».",
        ],
        note: "Elle est obligatoire pour le super administrateur et l’administrateur central.",
      },
    ],
    faq: [
      {
        q: "Le code à 6 chiffres est refusé.",
        a: "Saisissez le code affiché au moment même : il change toutes les 30 secondes. Si le refus continue, vérifiez que l’heure du téléphone est réglée automatiquement.",
      },
      {
        q: "J’ai perdu mon téléphone.",
        a: "À la connexion, choisissez « Utiliser un code de secours » et saisissez un de vos codes. Sinon, un administrateur peut réinitialiser votre double authentification depuis votre fiche utilisateur.",
      },
      {
        q: "Mon compte est verrouillé.",
        a: "Après 5 mots de passe ou codes faux, le compte est bloqué quelques minutes. Attendez, puis réessayez, ou demandez de l’aide à un administrateur.",
      },
    ],
    keywords: ["mot de passe", "2fa", "authenticator", "code", "sécurité", "verrouillé", "connexion"],
  },

  // ─── Admin · Catalogue ──────────────────────────────────────────────────
  {
    id: "products",
    space: "admin",
    group: "Catalogue",
    title: "Produits",
    summary:
      "Le catalogue central : fiche de chaque article (référence, désignation, catégorie, prix, seuil d’alerte, photo) et boutiques autorisées à le vendre.",
    where: "Menu › Catalogue › Produits",
    route: "/admin/products",
    matches: ["/admin/products"],
    permissions: ["products.manage", "products.read"],
    tasks: [
      {
        title: "Créer un produit",
        steps: [
          "Cliquez sur « Nouveau produit ».",
          "Renseignez la référence interne, la désignation et une catégorie feuille (le dernier niveau de l’arbre).",
          "Dans « Tarification initiale », saisissez le prix officiel USD, le prix d’achat USD et, si besoin, une remise en %.",
          "Indiquez le seuil d’alerte stock : en dessous, le produit apparaît dans les alertes.",
          "Ajoutez une photo dans « Visuel », puis enregistrez.",
        ],
      },
      {
        title: "Autoriser un produit dans une boutique",
        steps: [
          "Ouvrez la fiche du produit.",
          "Dans « Boutiques autorisées », cochez les boutiques qui peuvent le vendre, puis enregistrez.",
        ],
        note: "Un produit non autorisé est refusé à la caisse de cette boutique.",
      },
      {
        title: "Imprimer la liste des produits",
        steps: [
          "Filtrez si besoin (recherche, catégorie).",
          "Cliquez sur « Imprimer la liste » : un document A4 paysage s’ouvre, prêt à imprimer ou à enregistrer en PDF.",
        ],
      },
    ],
    faq: [
      {
        q: "Je ne trouve pas où changer le prix d’un produit existant.",
        a: "Les changements de prix et de remise passent par Catalogue › Prix & remises, pour garder l’historique.",
      },
      {
        q: "Le produit n’apparaît pas à la caisse.",
        a: "Vérifiez qu’il est « Actif » et autorisé dans la boutique (Boutiques autorisées).",
      },
    ],
    keywords: ["article", "fiche", "catalogue", "photo", "seuil", "référence"],
  },
  {
    id: "categories",
    space: "admin",
    group: "Catalogue",
    title: "Catégories",
    summary:
      "L’arbre des catégories a deux niveaux : des familles et leurs sous-catégories. Les produits se classent toujours sur une sous-catégorie (feuille).",
    where: "Menu › Catalogue › Catégories",
    route: "/admin/categories",
    matches: ["/admin/categories"],
    permissions: ["products.manage"],
    tasks: [
      {
        title: "Créer une famille et ses sous-catégories",
        steps: [
          "Cliquez sur « Nouvelle catégorie » pour créer la famille.",
          "Sur la famille, utilisez « Ajouter une sous-catégorie » pour chaque sous-catégorie.",
          "L’« Ordre d’affichage » règle l’ordre dans les listes.",
        ],
      },
    ],
    keywords: ["famille", "sous-catégorie", "classement"],
  },
  {
    id: "barcodes",
    space: "admin",
    group: "Catalogue",
    title: "Codes-barres",
    summary: "Chaque produit reçoit un code-barres unique (Code 128) à imprimer sur étiquettes et à scanner en caisse.",
    where: "Menu › Catalogue › Codes-barres",
    route: "/admin/barcodes",
    matches: ["/admin/barcodes"],
    permissions: ["barcodes.print", "products.manage"],
    tasks: [
      {
        title: "Donner un code aux produits qui n’en ont pas",
        steps: [
          "Filtrez sur « Sans code ».",
          "Cliquez sur « Générer les codes manquants », ou « Générer le code » sur un seul produit.",
        ],
      },
      {
        title: "Imprimer des étiquettes",
        steps: [
          "Sélectionnez les produits et réglez le nombre de copies avec « Ajouter une copie » / « Retirer une copie ».",
          "Cliquez sur « Imprimer le lot », ou « Imprimer l’étiquette » pour un seul produit.",
        ],
        note: "Les impressions sont enregistrées dans le journal.",
      },
    ],
    keywords: ["étiquette", "code 128", "scanner", "impression"],
  },
  {
    id: "pricing",
    space: "admin",
    group: "Catalogue",
    title: "Prix & remises",
    summary:
      "Modifier le prix officiel, le prix d’achat ou la remise d’un produit. Chaque changement est daté et motivé, et reste visible dans l’historique.",
    where: "Menu › Catalogue › Prix & remises",
    route: "/admin/pricing",
    matches: ["/admin/pricing"],
    permissions: ["prices.update", "discounts.update", "products.read", "products.manage"],
    tasks: [
      {
        title: "Changer un prix",
        steps: [
          "Recherchez le produit.",
          "Saisissez le nouveau prix officiel (USD) et, si besoin, le prix d’achat (USD).",
          "Indiquez le motif, puis « Historiser le prix ».",
        ],
      },
      {
        title: "Appliquer une remise",
        steps: [
          "Saisissez la remise en %, le motif, puis « Historiser la remise ».",
          "Le prix remisé s’applique aussitôt en caisse.",
        ],
      },
    ],
    keywords: ["tarif", "prix", "remise", "promotion", "historique"],
  },

  // ─── Admin · Stocks ─────────────────────────────────────────────────────
  {
    id: "central-warehouse",
    space: "admin",
    group: "Stocks",
    title: "Entrepôt central et réceptions fournisseur",
    summary:
      "Le stock de l’entrepôt, sa valorisation, les entrées de marchandise venant des fournisseurs et les ajustements autorisés. Les fournisseurs se gèrent dans leur propre page.",
    where: "Menu › Stocks › Entrepôt central (et Fournisseurs)",
    route: "/admin/central-warehouse",
    matches: ["/admin/central-warehouse", "/admin/suppliers", "/admin/goods-receipts"],
    permissions: ["stock.read", "receipts.validate", "suppliers.manage", "suppliers.read"],
    tasks: [
      {
        title: "Enregistrer une livraison fournisseur",
        steps: [
          "Cliquez sur « Réception fournisseur ».",
          "Choisissez le fournisseur et notez le bon de livraison.",
          "Ajoutez chaque produit avec la quantité reçue.",
          "Cliquez sur « Valider l’entrée en stock » : le stock de l’entrepôt augmente.",
        ],
      },
      {
        title: "Ajouter un fournisseur",
        steps: ["Stocks › Fournisseurs, puis « Nouveau fournisseur ».", "Renseignez la raison sociale et les coordonnées."],
      },
      {
        title: "Corriger le stock de l’entrepôt",
        steps: [
          "Choisissez « Ajuster le stock de l’entrepôt ».",
          "Indiquez le produit, la nouvelle quantité réelle et une justification, puis « Enregistrer l’ajustement ».",
        ],
        note: "L’ajustement est tracé dans les mouvements et le journal d’audit.",
      },
    ],
    keywords: ["entrepôt", "réception", "livraison", "fournisseur", "ajustement"],
  },
  {
    id: "stock-levels",
    space: "admin",
    group: "Stocks",
    title: "Soldes & mouvements",
    summary:
      "Le stock de chaque produit par lieu (entrepôt et boutiques), et l’historique de tous les mouvements : ventes, transferts, réceptions, inventaires, sorties internes.",
    where: "Menu › Stocks › Soldes & mouvements",
    route: "/admin/stock",
    matches: ["/admin/stock"],
    permissions: ["stock.read"],
    tasks: [
      {
        title: "Voir le stock d’un produit",
        steps: [
          "Dans « Soldes », filtrez par boutique ou entrepôt et recherchez le produit.",
          "L’état indique « Normal », « Sous le seuil » ou « Rupture ».",
        ],
      },
      {
        title: "Comprendre une variation de stock",
        steps: [
          "Ouvrez l’onglet des mouvements et filtrez sur le produit.",
          "Chaque ligne indique le type, le sens, la quantité, la date et l’auteur.",
        ],
      },
    ],
    keywords: ["stock", "solde", "quantité", "rupture", "mouvement", "historique"],
  },
  {
    id: "transfers",
    space: "admin",
    group: "Stocks",
    title: "Transferts entrepôt → boutique",
    summary:
      "Envoyer de la marchandise de l’entrepôt vers une boutique. Le transfert passe par plusieurs étapes, et la boutique confirme ce qu’elle a reçu.",
    where: "Menu › Stocks › Transferts",
    route: "/admin/transfers",
    matches: ["/admin/transfers"],
    permissions: ["transfers.create", "transfers.validate", "transfers.prepare_ship", "transfers.receive"],
    tasks: [
      {
        title: "Créer et envoyer un transfert",
        steps: [
          "Cliquez sur « Nouveau transfert », choisissez la boutique destinataire.",
          "Ajoutez les produits (« Ajouter un produit autorisé ») et les quantités, puis « Créer le brouillon ».",
          "Cliquez sur « Soumettre pour validation » : le transfert passe « En attente ».",
          "Un responsable clique « Valider et réserver » : la quantité est réservée à l’entrepôt.",
          "« Préparer », puis « Expédier (déduire de l’entrepôt) » : le stock quitte l’entrepôt et la fiche de transfert s’imprime.",
        ],
      },
      {
        title: "Suivre un transfert",
        steps: [
          "Filtrez par boutique dans la liste.",
          "Cliquez sur une ligne pour dérouler le détail des articles.",
          "Statuts : Brouillon, En attente, Validé, En préparation, Expédié, Partiellement réceptionné, Réceptionné, Annulé.",
        ],
      },
      {
        title: "Réimprimer la fiche de transfert",
        steps: ["Sur un transfert expédié ou reçu, cliquez sur l’icône d’imprimante."],
      },
    ],
    faq: [
      {
        q: "La boutique a reçu moins que prévu.",
        a: "À la réception, la caissière saisit la quantité réellement reçue : l’écart est signalé sur le transfert (« Écart signalé »).",
      },
      {
        q: "Qui peut créer un transfert ?",
        a: "Les administrateurs, le personnel administratif pour ses boutiques, et le gestionnaire d’entrepôt vers toutes les boutiques. La validation reste faite par un responsable qui a le droit de valider.",
      },
      {
        q: "Comment annuler un transfert ?",
        a: "« Annuler le transfert » avec un motif, tant qu’il n’a pas été expédié.",
      },
    ],
    keywords: ["transfert", "expédition", "réservation", "envoi", "réception"],
  },
  {
    id: "inventories",
    space: "admin",
    group: "Stocks",
    title: "Inventaires",
    summary:
      "Compter le stock réel d’un lieu, comparer avec le stock théorique, justifier les écarts puis valider : le stock est alors corrigé.",
    where: "Menu › Stocks › Inventaires",
    route: "/admin/inventories",
    matches: ["/admin/inventories"],
    permissions: ["inventory.conduct", "inventory.validate"],
    tasks: [
      {
        title: "Faire un inventaire",
        steps: [
          "Choisissez le lieu, puis « Ouvrir l’inventaire ».",
          "Cliquez sur « Démarrer le décompte » et saisissez les quantités comptées ; « Sauvegarder comptage » régulièrement.",
          "Justifiez chaque écart entre le stock compté et le stock théorique.",
          "Un responsable clique « Valider administrativement » : le stock est ajusté sur le comptage.",
        ],
        note: "Statuts : Brouillon, Ouvert, À valider, Validé, Annulé.",
      },
    ],
    keywords: ["inventaire", "comptage", "écart", "décompte"],
  },
  {
    id: "internal-issues",
    space: "admin",
    group: "Stocks",
    title: "Sorties internes",
    summary:
      "Retirer du stock des articles qui ne sont pas vendus (nettoyage, maintenance, usage interne, produit endommagé). Le stock ne bouge qu’après validation centrale.",
    where: "Menu › Stocks › Sorties internes",
    route: "/admin/internal-issues",
    matches: ["/admin/internal-issues"],
    permissions: ["internal_issues.request", "internal_issues.validate"],
    tasks: [
      {
        title: "Demander une sortie",
        steps: [
          "Cliquez sur « Demander une sortie ».",
          "Choisissez le lieu de sortie, le motif et les articles avec leurs quantités.",
          "Cliquez sur « Soumettre à validation » : la demande passe « En attente ».",
        ],
      },
      {
        title: "Valider ou rejeter",
        steps: [
          "Ouvrez la demande.",
          "« Approuver la sortie » (le stock diminue) ou « Rejeter » avec un motif.",
        ],
        note: "Pour une boutique, la caissière confirme d’abord la demande depuis la caisse.",
      },
      {
        title: "Imprimer le rapport des sorties",
        steps: [
          "Cliquez sur « Imprimer le rapport ».",
          "Choisissez la période, et si besoin le lieu, le statut et le motif.",
          "Cliquez sur « Imprimer le rapport » : le document s’ouvre pour l’impression ou l’enregistrement en PDF.",
        ],
        note: "Le rapport totalise les sorties validées par motif, par statut et par lieu, puis liste chaque article avec sa valeur au prix d’achat.",
      },
    ],
    keywords: ["sortie", "casse", "endommagé", "usage interne", "perte", "rapport", "imprimer"],
  },

  // ─── Admin · Ventes & caisse ────────────────────────────────────────────
  {
    id: "sales",
    space: "admin",
    group: "Ventes & caisse",
    title: "Historique des ventes",
    summary: "Toutes les ventes de votre périmètre, regroupées par jour, avec le détail des articles et des paiements.",
    where: "Menu › Ventes & caisse › Historique des ventes",
    route: "/admin/sales",
    matches: ["/admin/sales"],
    permissions: ["sales.void", "reports.read", "sales.create"],
    tasks: [
      {
        title: "Retrouver une vente",
        steps: [
          "Filtrez par période, boutique ou statut.",
          "Cliquez sur la ligne : elle se déroule et montre les articles et les paiements.",
        ],
      },
      {
        title: "Annuler une vente",
        steps: [
          "Déroulez la vente puis cliquez sur « Annuler cette vente… ».",
          "Saisissez votre mot de passe pour confirmer, puis « Annuler la vente ».",
        ],
        note: "Les articles reviennent dans le stock de la boutique. L’annulation reste tracée.",
      },
    ],
    keywords: ["vente", "ticket", "annuler", "remboursement", "journal"],
  },
  {
    id: "cash-sessions",
    space: "admin",
    group: "Ventes & caisse",
    title: "Sessions de caisse",
    summary:
      "Chaque ouverture de caisse crée une session : fond initial, ventes encaissées, dépenses du tiroir et solde théorique, puis l’écart constaté à la clôture.",
    where: "Menu › Ventes & caisse › Sessions de caisse",
    route: "/admin/cash-sessions",
    matches: ["/admin/cash-sessions"],
    permissions: ["cash.session", "reports.read"],
    tasks: [
      {
        title: "Contrôler une session",
        steps: [
          "Ouvrez la session dans la liste.",
          "Solde théorique : fond initial plus ventes en espèces, moins dépenses du tiroir.",
          "À la clôture, l’écart compare l’argent compté à ce solde théorique.",
        ],
      },
    ],
    faq: [
      {
        q: "Une session est restée ouverte.",
        a: "La caissière doit la clôturer depuis la caisse (menu Session › Clôturer la caisse) en comptant le tiroir.",
      },
    ],
    keywords: ["session", "tiroir", "fond de caisse", "écart", "clôture"],
  },
  {
    id: "cash-registers",
    space: "admin",
    group: "Ventes & caisse",
    title: "Caisses (terminaux)",
    summary: "Les caisses de chaque boutique. La caisse « par défaut » est proposée à l’ouverture de session.",
    where: "Menu › Ventes & caisse › Caisses",
    route: "/admin/cash-registers",
    matches: ["/admin/cash-registers"],
    permissions: ["stores.manage"],
    tasks: [
      {
        title: "Choisir la caisse par défaut d’une boutique",
        steps: ["Repérez la caisse dans la liste.", "Cliquez sur « Définir par défaut »."],
      },
    ],
    keywords: ["caisse", "terminal", "poste"],
  },

  // ─── Admin · Finance ────────────────────────────────────────────────────
  {
    id: "payments",
    space: "admin",
    group: "Finance",
    title: "Encaissements",
    summary:
      "Toutes les lignes de paiement (espèces USD ou CDF, M-Pesa, Orange Money, Airtel Money) avec le taux appliqué et le lien vers la vente.",
    where: "Menu › Finance › Encaissements",
    route: "/admin/payments",
    matches: ["/admin/payments"],
    permissions: ["reports.read", "sales.void", "sales.create"],
    tasks: [
      {
        title: "Vérifier les paiements mobile money",
        steps: [
          "Filtrez par moyen de paiement.",
          "Comparez la référence de transaction enregistrée avec le relevé de l’opérateur.",
        ],
      },
    ],
    keywords: ["paiement", "encaissement", "mpesa", "orange money", "airtel"],
  },
  {
    id: "expenses",
    space: "admin",
    group: "Finance",
    title: "Dépenses",
    summary:
      "Les charges d’une boutique ou de l’entrepôt, en USD ou CDF, avec justificatif. Une dépense payée depuis le tiroir de caisse doit être confirmée par la caissière.",
    where: "Menu › Finance › Dépenses",
    route: "/admin/expenses",
    matches: ["/admin/expenses"],
    permissions: ["expenses.manage", "reports.read"],
    tasks: [
      {
        title: "Enregistrer une dépense",
        steps: [
          "Cliquez sur « Nouvelle dépense ».",
          "Choisissez le site, la catégorie, le montant et la devise (USD ou CDF) ; joignez le justificatif si vous l’avez.",
          "Si l’argent est pris dans la caisse d’une boutique, cochez « Prélever le tiroir espèces » et choisissez la caisse concernée.",
          "La caissière confirme alors la sortie depuis la caisse : le solde théorique de sa session diminue.",
        ],
      },
      {
        title: "Corriger ou supprimer une dépense",
        steps: [
          "Dans le journal, cliquez sur le crayon (modifier) ou la corbeille (supprimer) au bout de la ligne.",
          "Vous pouvez corriger la catégorie, le montant, la devise et la description. Le site et la caisse ne se modifient pas : supprimez la dépense puis saisissez-la à nouveau.",
        ],
        note: "Possible uniquement le jour de l’enregistrement, jusqu’à minuit, et tant que la session de caisse liée est ouverte. Chaque correction et chaque suppression est tracée dans le journal d’audit.",
      },
    ],
    faq: [
      {
        q: "Pourquoi une dépense affiche un cadenas ?",
        a: "Elle a été enregistrée un jour précédent, ou la session de caisse qui l’a payée est clôturée. Elle ne peut plus être modifiée ni supprimée.",
      },
    ],
    keywords: ["dépense", "charge", "justificatif", "tiroir", "modifier", "supprimer", "corriger"],
  },
  {
    id: "exchange-rates",
    space: "admin",
    group: "Finance",
    title: "Taux de change",
    summary:
      "Deux taux USD → CDF : le taux d’encaissement (quand un client paie en CDF) et le taux de décaissement (monnaie rendue et dépenses en CDF).",
    where: "Menu › Finance › Taux de change",
    route: "/admin/exchange-rates",
    matches: ["/admin/exchange-rates"],
    permissions: ["exchange_rates.update", "reports.read"],
    tasks: [
      {
        title: "Mettre à jour les taux",
        steps: [
          "Saisissez le nouveau taux d’encaissement et le nouveau taux de décaissement.",
          "Cliquez sur « Enregistrer les nouveaux taux » : les caisses les utilisent aussitôt.",
        ],
        note: "Le taux en vigueur s’affiche en haut de l’écran (1 USD = … CDF).",
      },
    ],
    keywords: ["taux", "change", "cdf", "dollar", "encaissement", "décaissement"],
  },
  {
    id: "cash-vault",
    space: "admin",
    group: "Finance",
    title: "Coffre-fort, recouvrements et rapport quinzaine",
    summary:
      "Le coffre central reçoit l’argent ramassé dans les boutiques (recouvrements). Le rapport quinzaine consolide les mouvements pour le comptable.",
    where: "Menu › Finance › Coffre-fort / Recouvrements / Rapport quinzaine",
    route: "/admin/cash-remittances",
    matches: ["/admin/cash-vault", "/admin/cash-remittances", "/admin/vault-report"],
    permissions: ["vault.read", "vault.move", "vault.remit", "vault.deposit", "reports.read"],
    tasks: [
      {
        title: "Faire une tournée de recouvrement",
        steps: [
          "Dans Recouvrements, créez le bordereau (« Créer le bordereau ») avec les sessions de caisse clôturées à ramasser.",
          "Notez les dépenses de l’agent pendant la tournée.",
          "« Mettre en transit » au départ, puis « Déposer au coffre » à l’arrivée : le solde du coffre augmente du dépôt net.",
        ],
        note: "Statuts : Brouillon, En transit, Déposé, Annulé.",
      },
      {
        title: "Imprimer le PV de recouvrement d’une boutique",
        steps: [
          "Ouvrez le bordereau de la tournée.",
          "Dans « Caisses remisées », cliquez sur « Imprimer le PV de recouvrement » (ou « PV » suivi du code de la boutique quand la tournée en compte plusieurs).",
          "Faites signer le PV par la caissière et le recouvreur au moment de la remise, puis par le comptable au dépôt.",
        ],
        note: "Le PV reprend, caisse par caisse, le fond de caisse, l’attendu, le compté, l’écart et le montant remis, puis arrête la somme en toutes lettres. « Imprimer tous les PV » sort une page par boutique.",
      },
      {
        title: "Consulter le coffre",
        steps: ["Coffre-fort affiche le solde central et le journal : dépôts, versements banque, paiements d’achats, remises de fond aux boutiques."],
      },
    ],
    keywords: ["coffre", "recouvrement", "bordereau", "dépôt", "banque", "comptable", "pv", "procès-verbal", "recouvreur"],
  },

  // ─── Admin · Rapports ───────────────────────────────────────────────────
  {
    id: "reports",
    space: "admin",
    group: "Rapports",
    title: "Rapport & Exports",
    summary:
      "Synthèse commerciale de la période : chiffre d’affaires, marge, encaissements, stocks, écarts de caisse et transferts, avec exports Excel, CSV et PDF.",
    where: "Menu › Rapport & Exports",
    route: "/admin/reports",
    matches: ["=/admin/reports"],
    permissions: ["reports.read"],
    tasks: [
      {
        title: "Obtenir un rapport",
        steps: [
          "Choisissez la période et, si besoin, la boutique.",
          "« Imprimer » produit un document A4 complet ; « Exporter » propose Excel, CSV ou le PDF de synthèse.",
        ],
      },
    ],
    keywords: ["rapport", "export", "excel", "pdf", "synthèse", "marge"],
  },
  {
    id: "reports-tools",
    space: "admin",
    group: "Rapports",
    title: "Top ventes et bon de commande",
    summary:
      "Le classement des produits les plus vendus d’une boutique, et un bon de commande fournisseur calculé à partir des ventes et du stock de l’entrepôt.",
    where: "Menu › Rapport & Exports › Top ventes boutique / Bon de commande (ventes)",
    route: "/admin/reports/top-selling",
    matches: ["/admin/reports/top-selling", "/admin/reports/purchase-order"],
    permissions: ["reports.read"],
    tasks: [
      {
        title: "Imprimer le classement des ventes",
        steps: ["Choisissez la boutique et la période.", "Cliquez sur « Imprimer le classement »."],
      },
      {
        title: "Préparer une commande fournisseur",
        steps: [
          "Choisissez la période, la boutique (ou toutes) et la base de calcul.",
          "Choisissez le fournisseur, vérifiez les quantités, puis « Imprimer le bon de commande ».",
        ],
      },
    ],
    keywords: ["top", "classement", "bon de commande", "réapprovisionnement"],
  },

  {
    id: "financial-statements",
    space: "admin",
    group: "Rapports",
    title: "États financiers",
    summary:
      "Trois documents à imprimer pour une période : le compte de résultat, l’état des dépenses et la situation de trésorerie (caisses et coffre).",
    where: "Menu › Rapport & Exports › États financiers",
    route: "/admin/reports/financial-statements",
    matches: ["/admin/reports/financial-statements"],
    permissions: ["reports.read"],
    tasks: [
      {
        title: "Imprimer un état financier",
        steps: [
          "Choisissez la période : mois en cours, mois précédent, année en cours, ou « Dates au choix » avec les dates du et au.",
          "Choisissez toutes les boutiques ou une seule.",
          "Sur la carte de l’état voulu, cliquez sur « Imprimer » : le document A4 s’ouvre, prêt à imprimer ou à enregistrer en PDF.",
        ],
      },
      {
        title: "Lire le compte de résultat",
        steps: [
          "Chiffre d’affaires net = ventes avant remises, moins les remises accordées.",
          "Marge brute = chiffre d’affaires net, moins le coût d’achat des articles vendus.",
          "Résultat net = marge brute, moins les dépenses de la période.",
          "Les montants entre parenthèses sont retranchés ; les dépenses en CDF sont converties au taux de décaissement.",
        ],
      },
    ],
    faq: [
      {
        q: "Le coffre n’apparaît pas dans la situation de trésorerie.",
        a: "Le coffre est central : il figure seulement quand « Toutes les boutiques » est choisi.",
      },
      {
        q: "Pourquoi une colonne « Entrepôt et charges centrales » ?",
        a: "Elle regroupe les dépenses qui ne sont rattachées à aucune boutique, par exemple celles de l’entrepôt.",
      },
    ],
    keywords: ["états financiers", "compte de résultat", "bilan", "dépenses", "trésorerie", "coffre", "comptable", "résultat"],
  },

  // ─── Admin · Administration ─────────────────────────────────────────────
  {
    id: "users",
    space: "admin",
    group: "Administration",
    title: "Utilisateurs & Rôles",
    summary:
      "Créer les comptes, leur donner un rôle (qui fixe les permissions) et les affecter aux boutiques. Les caissiers doivent avoir au moins une boutique.",
    where: "Menu › Administration › Utilisateurs & Rôles",
    route: "/admin/users",
    matches: ["/admin/users", "/admin/roles"],
    permissions: ["users.manage", "roles.manage"],
    tasks: [
      {
        title: "Créer un compte",
        steps: [
          "Cliquez sur « Nouvel utilisateur ».",
          "Saisissez le prénom, le nom, l’e-mail, le mot de passe initial et le rôle.",
          "Ouvrez la fiche du compte et cochez ses boutiques ; choisissez la boutique principale.",
        ],
      },
      {
        title: "Aider quelqu’un qui a perdu son téléphone",
        steps: [
          "Ouvrez sa fiche utilisateur.",
          "Dans « Double authentification », cliquez sur « Réinitialiser » et confirmez.",
          "Ses sessions sont fermées ; il reconfigurera l’application à sa prochaine connexion.",
        ],
      },
      {
        title: "Désactiver un compte",
        steps: ["Ouvrez la fiche, cliquez sur « Désactiver » et confirmez. Ses sessions sont fermées."],
      },
    ],
    faq: [
      {
        q: "Je ne peux pas modifier un super administrateur.",
        a: "Seul un autre super administrateur peut le faire.",
      },
      {
        q: "Un compte se connecte mais ne voit aucune vente, caisse ni stock.",
        a: "Les rôles Caissier et Personnel administratif ne voient que les boutiques cochées dans leur fiche. Ouvrez la fiche, cochez ses boutiques (« Tout cocher » pour toutes), puis enregistrez. Les administrateurs et le comptable voient déjà tout le réseau.",
      },
    ],
    keywords: ["utilisateur", "compte", "rôle", "permission", "caissier", "désactiver"],
  },
  {
    id: "stores",
    space: "admin",
    group: "Administration",
    title: "Boutiques et entrepôt",
    summary: "La fiche de chaque boutique (code, ville, en-tête et pied du ticket de caisse) et celle de l’entrepôt central.",
    where: "Menu › Administration › Boutiques / Entrepôt",
    route: "/admin/stores",
    matches: ["/admin/stores", "/admin/warehouse"],
    permissions: ["stores.manage"],
    tasks: [
      {
        title: "Créer une boutique",
        steps: [
          "Cliquez sur « Nouvelle boutique », saisissez son code, son nom et sa ville.",
          "Dans la fiche, réglez l’en-tête et le pied du ticket : l’aperçu montre le rendu.",
          "Créez ou vérifiez sa caisse dans Ventes & caisse › Caisses.",
        ],
      },
    ],
    keywords: ["boutique", "magasin", "ticket", "entrepôt"],
  },
  {
    id: "settings",
    space: "admin",
    group: "Administration",
    title: "Paramètres et identité de l’entreprise",
    summary:
      "Le logo, l’image des rapports et factures, et les réglages : devises, stock, sécurité (mot de passe, sessions, double authentification pour tous) et notifications.",
    where: "Menu › Administration › Paramètres",
    route: "/admin/settings",
    matches: ["/admin/settings", "/admin/presentation", "/admin/administration"],
    permissions: ["settings.update", "settings.update_critical"],
    tasks: [
      {
        title: "Mettre le logo et l’image des documents",
        steps: [
          "En haut de Paramètres, dans « Identité visuelle », choisissez le logo.",
          "Ajoutez l’« Image rapports & factures » : elle apparaît en en-tête et en fond de page des documents imprimés.",
        ],
      },
      {
        title: "Modifier un réglage",
        steps: ["Changez la valeur dans sa section, puis enregistrez. Chaque modification est inscrite au journal d’audit."],
      },
    ],
    keywords: ["paramètre", "réglage", "logo", "sécurité", "présentation", "devise"],
  },
  {
    id: "audit",
    space: "admin",
    group: "Administration",
    title: "Journal d’audit et historique des connexions",
    summary:
      "Qui a fait quoi et quand : chaque action importante est enregistrée, avec l’avant et l’après. L’historique des connexions liste les connexions réussies et refusées.",
    where: "Menu › Administration › Journal d’audit / Historique des connexions",
    route: "/admin/audit",
    matches: ["/admin/audit", "/admin/login-history"],
    permissions: ["audit.read"],
    tasks: [
      {
        title: "Retrouver qui a modifié quelque chose",
        steps: [
          "Filtrez par domaine, action ou période.",
          "Cliquez sur la ligne : « Ce qui a changé » montre l’avant et l’après, « Contexte » l’auteur, la boutique et l’appareil.",
        ],
      },
      {
        title: "Repérer une tentative de connexion suspecte",
        steps: [
          "Dans l’historique des connexions, filtrez sur « Connexion refusée ».",
          "Déroulez la ligne pour voir l’appareil et l’adresse IP.",
        ],
      },
    ],
    keywords: ["audit", "trace", "historique", "connexion", "sécurité", "qui a fait"],
  },
  {
    id: "notifications",
    space: "admin",
    group: "Administration",
    title: "Notifications",
    summary: "Les alertes de stock, de transferts, de caisse et de changements de prix ou de taux.",
    where: "Menu › Administration › Notifications",
    route: "/admin/notifications",
    matches: ["/admin/notifications"],
    tasks: [
      {
        title: "Traiter les notifications",
        steps: ["Cliquez sur une notification pour ouvrir la page concernée.", "« Tout marquer comme lu » vide la liste des non-lues."],
      },
    ],
    keywords: ["notification", "alerte", "cloche"],
  },
  {
    id: "system",
    space: "admin",
    group: "Administration",
    title: "Système & sauvegardes",
    summary: "L’état du serveur et de la base de données, et les sauvegardes de la base.",
    where: "Menu › Administration › Système & sauvegardes",
    route: "/admin/system",
    matches: ["/admin/system"],
    permissions: ["settings.update", "settings.update_critical"],
    tasks: [
      {
        title: "Faire une sauvegarde maintenant",
        steps: ["Cliquez sur « Lancer une sauvegarde » et attendez la confirmation.", "La dernière réussite s’affiche avec sa date."],
      },
    ],
    keywords: ["sauvegarde", "backup", "serveur", "base de données"],
  },

  // ─── Caisse POS ─────────────────────────────────────────────────────────
  {
    id: "pos-open",
    space: "pos",
    group: "Démarrer",
    title: "Ouvrir la caisse",
    summary: "Avant la première vente de la journée, ouvrez une session de caisse en déclarant l’argent présent dans le tiroir.",
    route: "/pos",
    matches: ["=/pos"],
    tasks: [
      {
        title: "Ouvrir la session",
        steps: [
          "Vérifiez la boutique et la caisse affichées.",
          "Comptez le tiroir et saisissez le fond initial en USD et en CDF.",
          "Cliquez sur « Ouvrir la session de caisse ».",
        ],
      },
    ],
    faq: [
      {
        q: "« Ouvrez la session de caisse avant de scanner. »",
        a: "Aucune session n’est ouverte : ouvrez-la d’abord avec le fond de caisse.",
      },
      {
        q: "La session est verrouillée après une pause.",
        a: "Saisissez votre mot de passe (et le code de votre téléphone si demandé) pour reprendre là où vous étiez.",
      },
    ],
    keywords: ["ouvrir", "session", "fond de caisse", "démarrer"],
  },
  {
    id: "pos-sell",
    space: "pos",
    group: "Vendre",
    title: "Faire une vente",
    summary: "Ajoutez les articles au ticket en les scannant, en les cherchant ou en touchant leur photo.",
    route: "/pos",
    tasks: [
      {
        title: "Ajouter des articles",
        steps: [
          "Scannez le code-barres, ou tapez le nom dans « Scanner un code-barres ou rechercher un article… ».",
          "Ou choisissez une famille à gauche puis touchez l’article dans la grille.",
          "Chaque toucher ajoute une unité ; le ticket se remplit à droite.",
        ],
      },
      {
        title: "Corriger le ticket",
        steps: ["Utilisez − et + sur une ligne pour changer la quantité.", "La croix retire l’article du ticket."],
      },
    ],
    faq: [
      {
        q: "« Rupture sur cette boutique » ou « Stock insuffisant ».",
        a: "Le stock de la boutique ne suffit pas. Prévenez votre responsable pour un transfert.",
      },
      {
        q: "« Ce produit n’est pas autorisé à la vente dans cette boutique. »",
        a: "Le produit n’est pas autorisé pour votre boutique : un administrateur doit l’ajouter dans sa fiche produit.",
      },
    ],
    keywords: ["vente", "scanner", "article", "ticket", "panier", "quantité"],
  },
  {
    id: "pos-pay",
    space: "pos",
    group: "Vendre",
    title: "Encaisser",
    summary:
      "Le paiement se fait dans le ticket : espèces en USD ou en CDF, ou mobile money. Le client peut payer en plusieurs fois et en plusieurs moyens.",
    route: "/pos",
    tasks: [
      {
        title: "Encaisser en espèces",
        steps: [
          "Choisissez « Espèces » et la devise (USD ou CDF).",
          "Tapez le montant reçu au pavé, ou touchez « Exact ».",
          "La « Monnaie à rendre » s’affiche ; pour un rendu en CDF, elle est calculée au taux de décaissement.",
          "Cliquez sur « Valider et imprimer le ticket ».",
        ],
      },
      {
        title: "Encaisser en mobile money",
        steps: [
          "Choisissez M-Pesa, Orange Money ou Airtel Money.",
          "Saisissez la référence de la transaction (obligatoire) et le montant.",
          "Validez le ticket.",
        ],
      },
      {
        title: "Noter le client (facultatif)",
        steps: [
          "Sous le ticket, touchez « Ajouter le client ».",
          "Tapez son numéro : s’il est déjà venu, choisissez son nom dans la liste.",
          "Nouveau client : saisissez aussi son nom, puis « OK ».",
          "Son nom est imprimé sur le ticket. Le numéro reste dans Eyano pour le retrouver la prochaine fois.",
        ],
      },
    ],
    faq: [
      {
        q: "« Nouveau client : saisissez aussi son nom. »",
        a: "Ce numéro n’est pas encore connu : ajoutez le nom du client, ou retirez le numéro pour vendre sans client.",
      },
      {
        q: "« Saisissez le montant reçu ou touchez Exact. »",
        a: "Le montant reçu est vide : tapez-le au pavé ou touchez « Exact ».",
      },
      {
        q: "« Référence obligatoire. »",
        a: "Pour le mobile money, recopiez la référence du message de confirmation reçu par le client (3 caractères minimum).",
      },
    ],
    keywords: ["payer", "paiement", "espèces", "monnaie", "rendu", "mpesa", "orange", "airtel", "cdf", "client", "téléphone"],
  },
  {
    id: "pos-tickets",
    space: "pos",
    group: "Après la vente",
    title: "Tickets et ventes de la session",
    summary: "Réimprimez un ticket ou retrouvez vos dernières ventes depuis le menu Session.",
    route: "/pos",
    tasks: [
      {
        title: "Réimprimer le dernier ticket",
        steps: ["Ouvrez le menu « Session ».", "Choisissez « Réimprimer le dernier ticket »."],
      },
      {
        title: "Voir les ventes",
        steps: [
          "Menu « Session » › « Mes 5 dernières ventes » pour vos ventes récentes.",
          "« Historique des ventes » pour toute la session, « Résumé de la session » pour l’état du tiroir.",
        ],
      },
    ],
    faq: [
      {
        q: "Un client veut annuler sa vente.",
        a: "Une vente validée ne s’annule pas à la caisse. Prévenez un responsable : il l’annule depuis l’administration avec son mot de passe.",
      },
    ],
    keywords: ["ticket", "réimprimer", "historique", "dernières ventes"],
  },
  {
    id: "pos-close",
    space: "pos",
    group: "Fin de journée",
    title: "Clôturer la caisse et rapport du jour",
    summary: "En fin de journée, comptez le tiroir et clôturez la session. Le rapport du jour s’imprime en A4.",
    route: "/pos",
    tasks: [
      {
        title: "Clôturer",
        steps: [
          "Videz le ticket en cours (la clôture est impossible avec un panier).",
          "Menu « Session » › « Clôturer la caisse ».",
          "Imprimez le rapport du jour depuis la fenêtre de clôture (« Imprimer le rapport du jour »).",
          "Comptez l’argent et saisissez « Compté USD » et « Compté CDF » ; ajoutez une note en cas d’écart.",
          "Confirmez : l’écart avec le solde théorique est enregistré, puis la caisse vous déconnecte.",
        ],
      },
      {
        title: "Imprimer le rapport du jour",
        steps: [
          "Ouvrez « Clôturer la caisse », puis cliquez sur « Imprimer le rapport du jour ».",
          "Imprimez-le avant de confirmer la clôture : elle vous déconnecte de la caisse.",
        ],
      },
    ],
    keywords: ["clôture", "fermer", "fin de journée", "rapport", "comptage", "écart"],
  },
  {
    id: "pos-expenses",
    space: "pos",
    group: "Stock et confirmations",
    title: "Dépenses tiroir",
    summary:
      "Toute dépense payée avec l’argent du tiroir est enregistrée pour que le solde de caisse reste juste. Selon la boutique, la caissière la saisit elle-même ou confirme celle saisie par l’administration.",
    route: "/pos/confirm-expenses",
    matches: ["/pos/confirm-expenses"],
    permissions: ["cash.session"],
    tasks: [
      {
        title: "Enregistrer une dépense (boutiques autorisées)",
        steps: [
          "Ouvrez « Dépenses tiroir », onglet « Dépenses de la session » : la session de caisse doit être ouverte.",
          "Choisissez le type : transport des agents, achat de sachets, vidange poubelle ou autre dépense.",
          "Saisissez le montant et la devise. Pour une autre dépense, le motif est obligatoire.",
          "« Enregistrer la dépense » : le montant est retiré du solde théorique du tiroir.",
        ],
      },
      {
        title: "Confirmer une dépense de l’administration",
        steps: [
          "Ouvrez « Dépenses tiroir », onglet « À confirmer » (le bandeau d’alerte y mène directement).",
          "Vérifiez le montant remis, puis « Confirmer la sortie ».",
        ],
      },
    ],
    faq: [
      {
        q: "Je ne vois pas « Enregistrer une dépense ».",
        a: "Dans votre boutique, les dépenses sont saisies par l’administration. Elle peut l’autoriser dans Admin › Boutiques, rubrique « Dépenses de caisse ».",
      },
      {
        q: "« Le tiroir ne contient pas assez d’espèces. »",
        a: "Le montant dépasse l’argent prévu dans le tiroir pour cette devise. Vérifiez la devise choisie ou le montant.",
      },
    ],
    keywords: ["dépense", "tiroir", "confirmer", "sortie d'argent", "transport", "sachet", "poubelle"],
  },
  {
    id: "pos-remittances",
    space: "pos",
    group: "Fin de journée",
    title: "PV de recouvrement",
    summary:
      "Quand le recouvreur ramasse l’argent des caisses clôturées, la caissière imprime le procès-verbal de la remise, signé par elle, le recouvreur et le comptable.",
    route: "/pos/remittances",
    matches: ["/pos/remittances"],
    permissions: ["cash.session"],
    tasks: [
      {
        title: "Imprimer le PV au passage du recouvreur",
        steps: [
          "Ouvrez le menu Session › « PV de recouvrement ».",
          "Repérez le bordereau du recouvreur (numéro, date, montant), puis « Imprimer le PV ».",
          "Vérifiez les montants avec le recouvreur, signez tous les deux, puis remettez le PV pour la signature du comptable.",
        ],
        note: "La caisse n’affiche que les recouvrements du jour et les seules caisses de votre boutique. Pour un PV d’un autre jour, adressez-vous à l’administration ou à la comptabilité (Finance › Recouvrements).",
      },
    ],
    keywords: ["recouvrement", "pv", "procès-verbal", "recouvreur", "remise", "bordereau", "signature"],
  },
  {
    id: "pos-transfers",
    space: "pos",
    group: "Stock et confirmations",
    title: "Réceptionner un transfert",
    summary: "Quand l’entrepôt expédie de la marchandise vers votre boutique, contrôlez-la et confirmez ce que vous avez reçu.",
    route: "/pos/receive-transfers?status=SHIPPED",
    matches: ["/pos/receive-transfers"],
    permissions: ["transfers.receive", "transfers.create", "transfers.validate", "transfers.prepare_ship"],
    tasks: [
      {
        title: "Confirmer la réception",
        steps: [
          "Ouvrez la réception (bandeau « Transferts expédiés à réceptionner », la cloche, ou menu Session › Réception des transferts).",
          "Comptez chaque article et saisissez la quantité réellement reçue.",
          "Cliquez sur « Confirmer la réception » : le stock de la boutique augmente.",
        ],
        note: "Une différence avec la quantité expédiée est signalée automatiquement comme écart.",
      },
    ],
    keywords: ["transfert", "réception", "livraison", "marchandise", "écart"],
  },
  {
    id: "pos-internal-issues",
    space: "pos",
    group: "Stock et confirmations",
    title: "Confirmer une sortie interne",
    summary: "Une demande de sortie de stock pour votre boutique (casse, usage interne…) doit être confirmée en boutique avant la validation centrale.",
    route: "/pos/confirm-internal-issues",
    matches: ["/pos/confirm-internal-issues"],
    permissions: ["stock.read"],
    tasks: [
      {
        title: "Confirmer",
        steps: ["Ouvrez la page depuis le bandeau d’alerte ou la cloche.", "Vérifiez les articles, puis « Confirmer »."],
      },
    ],
    keywords: ["sortie interne", "casse", "confirmer"],
  },
];

/** Normalise pour la recherche : minuscules, sans accents ni ponctuation superflue. */
export function normalizeHelpText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, " ");
}

export function articleSearchText(article: HelpArticle): string {
  return normalizeHelpText(
    [
      article.title,
      article.summary,
      article.where ?? "",
      ...(article.keywords ?? []),
      ...article.tasks.flatMap((task) => [task.title, ...task.steps, task.note ?? ""]),
      ...(article.faq ?? []).flatMap((item) => [item.q, item.a]),
    ].join(" "),
  );
}

/** Article correspondant à une adresse de l'application (le début d'adresse le plus long l'emporte). */
export function findArticleForPath(articles: HelpArticle[], path: string): HelpArticle | null {
  let best: { article: HelpArticle; length: number } | null = null;
  for (const article of articles) {
    for (const match of article.matches ?? []) {
      const exact = match.startsWith("=");
      const target = exact ? match.slice(1) : match;
      const hit = exact ? path === target : path === target || path.startsWith(`${target}/`) || path.startsWith(`${target}?`);
      if (hit && (!best || target.length > best.length)) {
        best = { article, length: target.length };
      }
    }
  }
  return best?.article ?? null;
}

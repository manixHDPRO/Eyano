/** Variables d’environnement stables pour les e2e (avant chargement des modules Nest). */
process.env.NODE_ENV = process.env.NODE_ENV ?? "test";
process.env.CORS_ORIGIN = process.env.CORS_ORIGIN ?? "http://localhost:5173";
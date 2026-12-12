# Connexion Supabase

Les pages et les formulaires sont prêts, mais les demandes ne sont pas envoyées tant qu’un projet Supabase n’est pas créé et configuré.

1. Crée un projet Supabase et exécute `supabase/schema.sql` dans le SQL Editor.
2. Dans `supabase-config.js`, renseigne l’URL du projet et sa **clé publishable** (`sb_publishable_...`). Cette clé est destinée au navigateur; ne mets jamais la clé secrète (`sb_secret_...`) ou `service_role` dans ce fichier.
3. Crée un utilisateur admin dans **Authentication → Users**, puis récupère son UUID.
4. Depuis le SQL Editor, autorise uniquement ce compte :

   ```sql
   insert into public.admin_users (user_id, email)
   values ('UUID-DE-L-UTILISATEUR', 'adresse-admin@example.com');
   ```

5. Dans les réglages Auth de Supabase, ajoute l’URL publique du site aux URLs autorisées. Pour la prévisualisation locale, ajoute `http://127.0.0.1:8000`.
6. Déploie le site en HTTPS. Les formulaires permettent les demandes de devis ou les précommandes; les acomptes de 60 % sont suivis manuellement dans l’admin, sans paiement en ligne.

L’accès local avec `http://127.0.0.1:8000/admin.html` est autorisé pour le développement, mais Supabase doit rester accessible par Internet pour authentifier l’admin et charger ou modifier les demandes. Le site ne permet pas la connexion ni la gestion des demandes hors ligne. L’accès aux données des clients est réservé aux comptes présents dans `admin_users` par les politiques RLS. Le site ne conserve pas le mot de passe admin; la session est limitée à l’onglet courant. Les fichiers ne sont pas téléversés sur le site : le client peut fournir un lien HTTPS de partage ou envoyer son fichier après échange.

Avant d’activer les formulaires en production, complète `confidentialite.html` avec l’identité et les coordonnées réelles de la boutique, la région Supabase choisie et la durée de conservation des demandes. Prévois aussi une protection anti-spam côté hébergement.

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

L’accès local avec `http://127.0.0.1:8000/admin.html` est autorisé pour le développement. Pour l’utiliser, démarre un serveur HTTP local depuis le dossier du site; ne l’ouvre pas en `file://`. L’authentification en ligne et toute synchronisation nécessitent toujours une connexion Internet vers Supabase.

Après t’être connecté en ligne, tu peux créer dans l’administration une copie locale chiffrée des demandes affichées. Choisis une phrase secrète locale distincte de ton mot de passe Supabase (12 caractères minimum) et conserve-la : sans elle, cette copie ne peut pas être déverrouillée. En cas de perte d’Internet, « Accéder hors ligne » permet de consulter cette copie et d’enregistrer localement les changements de statut, de devis, de notes internes et d’acompte. Quand Internet revient, reconnecte-toi à Supabase et lance « Synchroniser les changements ». Si une demande a été modifiée ou supprimée entre-temps, l’administration demande une décision manuelle; elle n’écrase pas automatiquement une modification concurrente.

Cette copie contient des données de clients. Elle est chiffrée dans le stockage du navigateur sur cet appareil et ce profil uniquement : utilise un appareil de confiance et supprime la copie depuis l’administration sur un appareil partagé. Ce n’est ni une sauvegarde durable ni un accès depuis un autre appareil. Supprimer les données du navigateur peut supprimer la copie. Supabase doit rester accessible pour authentifier l’admin, charger les changements en ligne et les synchroniser. L’accès aux données des clients est réservé aux comptes présents dans `admin_users` par les politiques RLS. Le site ne conserve pas le mot de passe admin; la session est limitée à l’onglet courant. Les fichiers ne sont pas téléversés sur le site : le client peut fournir un lien HTTPS de partage ou envoyer son fichier après échange.

Avant d’activer les formulaires en production, complète `confidentialite.html` avec l’identité et les coordonnées réelles de la boutique, la région Supabase choisie et la durée de conservation des demandes. Prévois aussi une protection anti-spam côté hébergement.

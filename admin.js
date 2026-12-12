(() => {
  const config = window.SUPABASE_CONFIG || {};
  const loginPanel = document.querySelector("#admin-login-panel");
  const dashboard = document.querySelector("#admin-dashboard");
  const loginForm = document.querySelector("#admin-login-form");
  const loginFeedback = document.querySelector("#admin-login-feedback");
  const resetPanel = document.querySelector("#admin-reset-panel");
  const resetForm = document.querySelector("#admin-password-reset-form");
  const resetFeedback = document.querySelector("#admin-reset-feedback");
  const recoveryParams = new URLSearchParams(location.hash.slice(1));
  const recoveryQueryParams = new URLSearchParams(location.search);
  const recoveryToken =
    recoveryParams.get("access_token") ||
    recoveryQueryParams.get("access_token");
  const isPasswordRecovery =
    recoveryParams.get("type") === "recovery" ||
    recoveryQueryParams.get("type") === "recovery";
  const isValidRecoveryToken =
    typeof recoveryToken === "string" &&
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(recoveryToken);
  if (recoveryQueryParams.has("access_token")) {
    history.replaceState(null, "", location.pathname);
  }
  const orderList = document.querySelector("#admin-orders");
  const dashboardFeedback = document.querySelector("#admin-feedback");
  const sessionKey = "atelier-admin-session";
  const activityNames = {
    serigraphie: "Sérigraphie",
    impression: "Impression",
    papeterie: "Papeterie",
    reliure: "Reliure",
    cartonnage: "Cartonnage",
    librairie: "Librairie",
    "fournitures-scolaires": "Fournitures scolaires",
  };
  const statuses = [
    ["nouvelle", "Nouvelle"],
    ["devis_en_cours", "Devis en cours"],
    ["devis_envoye", "Devis envoyé"],
    ["acompte_a_regler", "Acompte à régler"],
    ["acompte_recu", "Acompte reçu"],
    ["en_production", "En production"],
    ["terminee", "Terminée"],
    ["annulee", "Annulée"],
  ];

  function isConfigured() {
    return (
      /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.url || "") &&
      Boolean(config.publishableKey) &&
      !config.publishableKey.includes("YOUR_")
    );
  }

  function getSession() {
    try {
      return JSON.parse(sessionStorage.getItem(sessionKey));
    } catch (error) {
      sessionStorage.removeItem(sessionKey);
      return null;
    }
  }

  function setMessage(element, message, isError) {
    element.textContent = message;
    element.hidden = !message;
    element.classList.toggle("admin-error", Boolean(isError));
  }

  async function fetchSupabase(url, options) {
    try {
      return await fetch(url, options);
    } catch (error) {
      if (error instanceof TypeError) {
        throw new Error(
          "Impossible de joindre Supabase. Vérifie ta connexion Internet et la configuration du projet, puis réessaie.",
        );
      }
      throw error;
    }
  }

  async function api(path, options, accessToken) {
    if (!isConfigured())
      throw new Error(
        "Configure d’abord l’URL Supabase et la clé anon publique dans supabase-config.js.",
      );
    const response = await fetchSupabase(`${config.url}${path}`, {
      ...options,
      headers: {
        apikey: config.publishableKey,
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(options && options.headers),
      },
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(
        `Erreur serveur (${response.status}) : ${detail.slice(0, 220)}`,
      );
    }
    if (response.status === 204) return null;
    return response.json();
  }

  function showDashboard() {
    loginPanel.hidden = true;
    dashboard.hidden = false;
    loadOrders();
  }

  function formatDate(value) {
    return new Date(value).toLocaleString("fr-FR", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }

  function createField(labelText, control) {
    const label = document.createElement("label");
    label.append(document.createTextNode(labelText), control);
    return label;
  }

  function makeOrderCard(order) {
    const article = document.createElement("article");
    article.className = "admin-order";

    const head = document.createElement("div");
    head.className = "admin-order-head";
    const headingBlock = document.createElement("div");
    const heading = document.createElement("h3");
    heading.textContent = `${activityNames[order.activity_slug] || order.activity_slug} · ${order.request_type === "precommande" ? "Précommande" : "Demande de devis"}`;
    const metadata = document.createElement("p");
    metadata.className = "admin-order-meta";
    metadata.textContent = `${formatDate(order.created_at)} · Réf. ${order.id.slice(0, 8).toUpperCase()} · ${order.customer_name} · ${order.email} · ${order.phone}`;
    headingBlock.append(heading, metadata);
    const emailLink = document.createElement("a");
    emailLink.href = `mailto:${encodeURIComponent(order.email)}?subject=${encodeURIComponent(`Votre demande ${order.id.slice(0, 8).toUpperCase()}`)}`;
    emailLink.className = "text-link";
    emailLink.textContent = "Répondre";
    head.append(headingBlock, emailLink);

    const details = document.createElement("p");
    details.className = "admin-order-details";
    const attributes = [
      `Quantité : ${order.quantity}`,
      `Format : ${order.dimensions || "à préciser"}`,
      `Retrait/livraison : ${order.fulfillment}`,
      `Paiement souhaité : ${order.payment_preference || "à convenir"}`,
      `Date souhaitée : ${order.desired_date || "non précisée"}`,
      order.request_type === "precommande"
        ? `Acompte : 60 % · ${order.deposit_paid ? "reçu" : "à régler après validation du devis"}`
        : "Acompte : sans objet",
      order.file_link
        ? `Fichier : ${order.file_link}`
        : "Fichier : à transmettre après échange",
      `Projet : ${order.project_details}`,
    ];
    details.textContent = attributes.join(" · ");

    const updateForm = document.createElement("form");
    updateForm.className = "admin-order-update";
    const statusSelect = document.createElement("select");
    statusSelect.name = "status";
    statuses.forEach(([value, labelText]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = labelText;
      option.selected = value === order.status;
      statusSelect.append(option);
    });
    const quoteInput = document.createElement("input");
    quoteInput.name = "quote_amount";
    quoteInput.type = "number";
    quoteInput.min = "0";
    quoteInput.step = "0.01";
    quoteInput.value = order.quote_amount ?? "";
    quoteInput.placeholder = "Laisser vide si non chiffré";
    const notesInput = document.createElement("textarea");
    notesInput.name = "admin_notes";
    notesInput.value = order.admin_notes || "";
    notesInput.placeholder = "Notes internes, non visibles par le client";
    const depositLabel = document.createElement("label");
    depositLabel.className = "consent-row";
    const depositCheckbox = document.createElement("input");
    depositCheckbox.name = "deposit_paid";
    depositCheckbox.type = "checkbox";
    depositCheckbox.checked = Boolean(order.deposit_paid);
    depositCheckbox.disabled = order.request_type !== "precommande";
    depositLabel.append(
      depositCheckbox,
      document.createTextNode("Acompte de 60 % reçu"),
    );
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "button button-dark";
    submit.textContent = "Enregistrer";
    updateForm.append(
      createField("Statut", statusSelect),
      createField("Montant du devis (EUR)", quoteInput),
      createField("Note interne", notesInput),
      depositLabel,
      submit,
    );
    updateForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const session = getSession();
        const amount = quoteInput.value.trim();
        const body = {
          status: statusSelect.value,
          quote_amount: amount ? Number(amount) : null,
          admin_notes: notesInput.value.trim() || null,
          deposit_paid: depositCheckbox.checked,
        };
        await api(
          `/rest/v1/orders?id=eq.${encodeURIComponent(order.id)}`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Prefer: "return=minimal",
            },
            body: JSON.stringify(body),
          },
          session.access_token,
        );
        await loadOrders();
        setMessage(dashboardFeedback, "Commande mise à jour.", false);
      } catch (error) {
        setMessage(dashboardFeedback, error.message, true);
      } finally {
        submit.disabled = false;
      }
    });

    article.append(head, details, updateForm);
    return article;
  }

  async function loadOrders() {
    setMessage(dashboardFeedback, "Chargement des demandes…", false);
    orderList.replaceChildren();
    try {
      const session = getSession();
      const orders = await api(
        "/rest/v1/orders?select=*&order=created_at.desc",
        {},
        session.access_token,
      );
      if (!orders.length) {
        const empty = document.createElement("p");
        empty.className = "admin-empty";
        empty.textContent = "Aucune demande pour le moment.";
        orderList.append(empty);
      } else {
        orders.forEach((order) => orderList.append(makeOrderCard(order)));
      }
      setMessage(dashboardFeedback, "", false);
    } catch (error) {
      setMessage(dashboardFeedback, error.message, true);
      if (error.message.includes("(401)") || error.message.includes("(403)")) {
        sessionStorage.removeItem(sessionKey);
        loginPanel.hidden = false;
        dashboard.hidden = true;
      }
    }
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setMessage(loginFeedback, "", false);
    if (!isConfigured()) {
      setMessage(
        loginFeedback,
        "Configure d’abord Supabase (voir SUPABASE-SETUP.md).",
        true,
      );
      return;
    }
    if (
      location.protocol !== "https:" &&
      !["localhost", "127.0.0.1"].includes(location.hostname)
    ) {
      setMessage(
        loginFeedback,
        "Utilise HTTPS en ligne, ou http://localhost / http://127.0.0.1 pour un accès local.",
        true,
      );
      return;
    }

    const submit = loginForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const response = await fetchSupabase(
        `${config.url}/auth/v1/token?grant_type=password`,
        {
          method: "POST",
          headers: {
            apikey: config.publishableKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email: loginForm.elements.namedItem("email").value.trim(),
            password: loginForm.elements.namedItem("password").value,
          }),
        },
      );
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(
          `Connexion refusée (${response.status}). ${detail.slice(0, 180)}`,
        );
      }
      const session = await response.json();
      sessionStorage.setItem(
        sessionKey,
        JSON.stringify({
          access_token: session.access_token,
          email: session.user.email,
        }),
      );
      const admins = await api(
        "/rest/v1/admin_users?select=user_id&limit=1",
        {},
        session.access_token,
      );
      if (!admins.length) {
        sessionStorage.removeItem(sessionKey);
        throw new Error("Ce compte n’a pas encore le rôle administrateur.");
      }
      loginForm.reset();
      showDashboard();
    } catch (error) {
      setMessage(loginFeedback, error.message, true);
    } finally {
      submit.disabled = false;
    }
  });

  resetForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setMessage(resetFeedback, "", false);
    const password = resetForm.elements.namedItem("password").value;
    const passwordConfirmation = resetForm.elements.namedItem(
      "password_confirmation",
    ).value;
    if (password !== passwordConfirmation) {
      setMessage(resetFeedback, "Les mots de passe ne correspondent pas.", true);
      return;
    }
    if (!isValidRecoveryToken) {
      setMessage(
        resetFeedback,
        "Lien de réinitialisation invalide. Ouvre le lien reçu par e-mail ou demande un nouvel e-mail.",
        true,
      );
      return;
    }

    const submit = resetForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await api(
        "/auth/v1/user",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        },
        recoveryToken,
      );
      history.replaceState(null, "", location.pathname);
      resetForm.reset();
      resetPanel.hidden = true;
      loginPanel.hidden = false;
      setMessage(
        loginFeedback,
        "Mot de passe modifié. Tu peux maintenant te connecter.",
        false,
      );
    } catch (error) {
      setMessage(resetFeedback, error.message, true);
    } finally {
      submit.disabled = false;
    }
  });

  document
    .querySelector("#admin-refresh")
    .addEventListener("click", loadOrders);
  document.querySelector("#admin-logout").addEventListener("click", () => {
    sessionStorage.removeItem(sessionKey);
    dashboard.hidden = true;
    loginPanel.hidden = false;
    setMessage(loginFeedback, "Session fermée.", false);
  });

  if (isPasswordRecovery) {
    loginPanel.hidden = true;
    dashboard.hidden = true;
    resetPanel.hidden = false;
    if (!isValidRecoveryToken) {
      setMessage(
        resetFeedback,
        "Lien de réinitialisation invalide. Ouvre le lien reçu par e-mail ou demande un nouvel e-mail.",
        true,
      );
    }
  } else if (getSession()) {
    showDashboard();
  }
})();

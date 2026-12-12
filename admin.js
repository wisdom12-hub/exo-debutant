(() => {
  const config = window.SUPABASE_CONFIG || {};
  const loginPanel = document.querySelector("#admin-login-panel");
  const dashboard = document.querySelector("#admin-dashboard");
  const loginForm = document.querySelector("#admin-login-form");
  const loginFeedback = document.querySelector("#admin-login-feedback");
  const resetPanel = document.querySelector("#admin-reset-panel");
  const resetForm = document.querySelector("#admin-password-reset-form");
  const resetFeedback = document.querySelector("#admin-reset-feedback");
  const offlineLoginPanel = document.querySelector("#admin-offline-login-panel");
  const offlineLoginForm = document.querySelector("#admin-offline-login-form");
  const offlineLoginFeedback = document.querySelector(
    "#admin-offline-login-feedback",
  );
  const offlineOpenButton = document.querySelector("#admin-offline-open");
  const onlineReturnButton = document.querySelector("#admin-online-return");
  const offlineTools = document.querySelector("#admin-offline-tools");
  const offlineDescription = document.querySelector("#admin-offline-description");
  const offlineSetupForm = document.querySelector("#admin-offline-setup-form");
  const offlineActions = document.querySelector("#admin-offline-actions");
  const offlineSyncButton = document.querySelector("#admin-offline-sync");
  const offlineDeleteButton = document.querySelector("#admin-offline-delete");
  const offlineFeedback = document.querySelector("#admin-offline-feedback");
  const offlineApi = window.AdminOffline;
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
  let offlineMode = false;
  let offlineContext = null;
  let offlineData = null;
  let serverOrders = [];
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
    offlineLoginPanel.hidden = true;
    dashboard.hidden = false;
    offlineMode = false;
    loadOrders();
  }

  function renderOrders(orders) {
    orderList.replaceChildren();
    if (!orders.length) {
      const empty = document.createElement("p");
      empty.className = "admin-empty";
      empty.textContent = "Aucune demande pour le moment.";
      orderList.append(empty);
      return;
    }
    orders.forEach((order) => orderList.append(makeOrderCard(order)));
  }

  const offlineFields = [
    "status",
    "quote_amount",
    "admin_notes",
    "deposit_paid",
  ];

  function offlineValues(order) {
    return Object.fromEntries(
      offlineFields.map((field) => [field, order[field] ?? null]),
    );
  }

  function valuesMatch(field, left, right) {
    if (field === "quote_amount") {
      const leftValue = left === "" || left == null ? null : Number(left);
      const rightValue = right === "" || right == null ? null : Number(right);
      return leftValue === rightValue;
    }
    if (field === "admin_notes") return (left || null) === (right || null);
    if (field === "deposit_paid") return Boolean(left) === Boolean(right);
    return left === right;
  }

  function conflictFields(serverOrder, pending) {
    return Object.keys(pending.patch).filter(
      (field) =>
        !valuesMatch(field, serverOrder[field], pending.base[field]) &&
        !valuesMatch(field, serverOrder[field], pending.patch[field]),
    );
  }

  function patchIsApplied(serverOrder, pending) {
    return Object.keys(pending.patch).every((field) =>
      valuesMatch(field, serverOrder[field], pending.patch[field]),
    );
  }

  function postgrestEquals(value) {
    const escaped = String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return `eq."${escaped}"`;
  }

  function orderMatchPath(orderId, expectedValues) {
    const filters = new URLSearchParams({ id: `eq.${orderId}` });
    Object.entries(expectedValues).forEach(([field, value]) => {
      filters.set(
        field,
        value == null ? "is.null" : postgrestEquals(value),
      );
    });
    return `/rest/v1/orders?${filters.toString()}`;
  }

  function overlayPendingUpdates(orders) {
    const updates = offlineData?.pendingUpdates || {};
    const merged = orders.map((order) => {
      const pending = updates[order.id];
      return pending ? { ...order, ...pending.patch } : order;
    });
    const serverIds = new Set(orders.map((order) => order.id));
    for (const [orderId, pending] of Object.entries(updates)) {
      if (!serverIds.has(orderId) && pending.conflict?.server === null) {
        const cached = offlineData.orders.find((order) => order.id === orderId);
        if (cached) merged.push({ ...cached, ...pending.patch });
      }
    }
    return merged;
  }

  async function refreshOfflineAccessButton() {
    try {
      offlineOpenButton.hidden = !(await offlineApi.hasCache());
    } catch (error) {
      offlineOpenButton.hidden = true;
      setMessage(
        loginFeedback,
        "Le stockage hors ligne n’est pas disponible dans ce navigateur.",
        true,
      );
    }
  }

  async function prepareOfflineTools(orders) {
    offlineTools.hidden = false;
    offlineSetupForm.hidden = false;
    offlineActions.hidden = true;
    const hasCache = await offlineApi.hasCache();
    offlineOpenButton.hidden = !hasCache;
    offlineDescription.textContent = hasCache
      ? "Une copie chiffrée existe sur cet appareil. Saisis sa phrase secrète pour la déverrouiller et synchroniser les changements en attente."
      : `Crée une phrase secrète distincte de ton mot de passe Supabase pour chiffrer ${orders.length} demande(s) sur cet appareil.`;
  }

  async function saveOfflineData() {
    if (offlineContext && offlineData) {
      offlineData.updatedAt = new Date().toISOString();
      await offlineApi.save(offlineContext, offlineData);
    }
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

    const pending = offlineData?.pendingUpdates?.[order.id];
    let conflictBox = null;
    if (pending?.conflict) {
      conflictBox = document.createElement("div");
      conflictBox.className = "admin-conflict";
      const message = document.createElement("p");
      message.textContent = pending.conflict.server
        ? `Cette demande a aussi changé en ligne (${pending.conflict.fields.join(", ")}). Choisis quelle version conserver.`
        : "Cette demande n’existe plus en ligne. Tu peux supprimer sa copie locale.";
      const actions = document.createElement("div");
      actions.className = "admin-conflict-actions";
      const keepLocal = document.createElement("button");
      keepLocal.type = "button";
      keepLocal.className = "filter-button";
      keepLocal.textContent = "Garder mes changements";
      keepLocal.disabled = !pending.conflict.server;
      keepLocal.addEventListener("click", () =>
        resolveOfflineConflict(order.id, true),
      );
      const keepServer = document.createElement("button");
      keepServer.type = "button";
      keepServer.className = "filter-button";
      keepServer.textContent = pending.conflict.server
        ? "Garder la version en ligne"
        : "Supprimer la copie locale";
      keepServer.addEventListener("click", () =>
        resolveOfflineConflict(order.id, false),
      );
      actions.append(keepLocal, keepServer);
      conflictBox.append(message, actions);
    } else if (pending) {
      conflictBox = document.createElement("div");
      conflictBox.className = "admin-conflict";
      const message = document.createElement("p");
      message.textContent = "Modifications hors ligne en attente de synchronisation.";
      conflictBox.append(message);
    }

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
        if (offlineMode) {
          const currentPending = offlineData.pendingUpdates[order.id];
          offlineData.pendingUpdates[order.id] = {
            base: currentPending?.base || offlineValues(order),
            patch: body,
            conflict: null,
          };
          offlineData.orders = offlineData.orders.map((cachedOrder) =>
            cachedOrder.id === order.id
              ? { ...cachedOrder, ...body }
              : cachedOrder,
          );
          await saveOfflineData();
          renderOrders(offlineData.orders);
          setMessage(
            dashboardFeedback,
            "Changements enregistrés sur cet appareil; ils seront synchronisés en ligne plus tard.",
            false,
          );
          return;
        }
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

    article.append(head, details);
    if (conflictBox) article.append(conflictBox);
    article.append(updateForm);
    return article;
  }

  async function synchronizePendingUpdates(serverOrders) {
    const session = getSession();
    if (!session) {
      throw new Error("Connecte-toi à Supabase pour synchroniser les changements.");
    }

    let synced = 0;
    for (const [orderId, pending] of Object.entries(
      offlineData.pendingUpdates,
    )) {
      if (pending.conflict) continue;
      const current = serverOrders.find((order) => order.id === orderId);
      if (!current) {
        pending.conflict = { server: null, fields: [] };
        continue;
      }
      const conflicts = conflictFields(current, pending);
      if (conflicts.length) {
        pending.conflict = { server: current, fields: conflicts };
        continue;
      }
      const fieldsToApply = Object.keys(pending.patch).filter(
        (field) => !valuesMatch(field, current[field], pending.patch[field]),
      );
      if (!fieldsToApply.length) {
        delete offlineData.pendingUpdates[orderId];
        synced += 1;
        continue;
      }
      const body = Object.fromEntries(
        fieldsToApply.map((field) => [field, pending.patch[field]]),
      );
      const expected = Object.fromEntries(
        fieldsToApply.map((field) => [field, pending.base[field]]),
      );
      const updated = await api(
        orderMatchPath(orderId, expected),
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Prefer: "return=representation",
          },
          body: JSON.stringify(body),
        },
        session.access_token,
      );
      if (!updated.length) {
        const latest = await api(
          `/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=*`,
          {},
          session.access_token,
        );
        if (!latest.length) {
          pending.conflict = { server: null, fields: [] };
        } else {
          const latestConflicts = conflictFields(latest[0], pending);
          if (patchIsApplied(latest[0], pending)) {
            Object.assign(current, latest[0]);
            delete offlineData.pendingUpdates[orderId];
            synced += 1;
          } else {
            pending.conflict = {
              server: latest[0],
              fields:
                latestConflicts.length > 0
                  ? latestConflicts
                  : Object.keys(pending.patch).filter(
                      (field) =>
                        !valuesMatch(
                          field,
                          latest[0][field],
                          pending.patch[field],
                        ),
                    ),
            };
          }
        }
        continue;
      }
      Object.assign(current, updated[0]);
      delete offlineData.pendingUpdates[orderId];
      synced += 1;
    }

    offlineData.orders = overlayPendingUpdates(serverOrders);
    await saveOfflineData();
    return {
      orders: offlineData.orders,
      synced,
      conflicts: Object.values(offlineData.pendingUpdates).filter(
        (pending) => pending.conflict,
      ).length,
    };
  }

  async function resolveOfflineConflict(orderId, keepLocal) {
    const pending = offlineData?.pendingUpdates?.[orderId];
    if (!pending?.conflict) return;
    const serverOrder = pending.conflict.server;
    try {
      if (keepLocal) {
        if (!serverOrder) {
          throw new Error("Cette demande a été supprimée en ligne.");
        }
        const session = getSession();
        if (!session) {
          loginPanel.hidden = false;
          setMessage(
            loginFeedback,
            "Connecte-toi à Supabase pour résoudre ce conflit.",
            true,
          );
          return;
        }
        const fieldsToApply = Object.keys(pending.patch).filter(
          (field) =>
            !valuesMatch(
              field,
              serverOrder[field],
              pending.patch[field],
            ),
        );
        if (fieldsToApply.length) {
          const expected = Object.fromEntries(
            fieldsToApply.map((field) => [field, serverOrder[field] ?? null]),
          );
          const body = Object.fromEntries(
            fieldsToApply.map((field) => [field, pending.patch[field]]),
          );
          const updated = await api(
            orderMatchPath(orderId, expected),
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                Prefer: "return=representation",
              },
              body: JSON.stringify(body),
            },
            session.access_token,
          );
          if (!updated.length) {
            const latest = await api(
              `/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=*`,
              {},
              session.access_token,
            );
            if (!latest.length) {
              pending.conflict = { server: null, fields: [] };
            } else {
              const conflicts = conflictFields(latest[0], pending);
              if (patchIsApplied(latest[0], pending)) {
                offlineData.orders = offlineData.orders.map((order) =>
                  order.id === orderId ? latest[0] : order,
                );
                delete offlineData.pendingUpdates[orderId];
              } else {
                pending.conflict = {
                  server: latest[0],
                  fields:
                    conflicts.length > 0
                      ? conflicts
                      : Object.keys(pending.patch).filter(
                          (field) =>
                            !valuesMatch(
                              field,
                              latest[0][field],
                              pending.patch[field],
                            ),
                        ),
                };
              }
            }
            const conflictRemains = Boolean(
              offlineData.pendingUpdates[orderId],
            );
            await saveOfflineData();
            await loadOrders();
            setMessage(
              offlineFeedback,
              conflictRemains
                ? "Cette demande a encore changé en ligne. Vérifie le conflit avant de réessayer."
                : "Les changements étaient déjà enregistrés en ligne.",
              conflictRemains,
            );
            return;
          }
        }
      } else if (serverOrder) {
        offlineData.orders = offlineData.orders.map((order) =>
          order.id === orderId ? serverOrder : order,
        );
      } else {
        offlineData.orders = offlineData.orders.filter(
          (order) => order.id !== orderId,
        );
      }
      delete offlineData.pendingUpdates[orderId];
      await saveOfflineData();
      await loadOrders();
      setMessage(
        offlineFeedback,
        keepLocal
          ? "Tes changements ont été appliqués à la version en ligne."
          : "La version en ligne a été conservée.",
        false,
      );
    } catch (error) {
      setMessage(offlineFeedback, error.message, true);
    }
  }

  async function loadOrders() {
    if (offlineMode) {
      renderOrders(offlineData.orders);
      setMessage(
        dashboardFeedback,
        "Mode hors ligne : les changements restent sur cet appareil jusqu’à leur synchronisation.",
        false,
      );
      return;
    }
    setMessage(dashboardFeedback, "Chargement des demandes…", false);
    orderList.replaceChildren();
    try {
      const session = getSession();
      if (!session) {
        throw new Error("Connecte-toi à Supabase pour charger les demandes.");
      }
      const orders = await api(
        "/rest/v1/orders?select=*&order=created_at.desc",
        {},
        session.access_token,
      );
      serverOrders = orders;
      if (offlineContext && offlineData) {
        const result = await synchronizePendingUpdates(orders);
        renderOrders(result.orders);
        if (result.synced || result.conflicts) {
          setMessage(
            dashboardFeedback,
            `Synchronisation : ${result.synced} changement(s) appliqué(s), ${result.conflicts} conflit(s) à vérifier.`,
            result.conflicts > 0,
          );
        } else {
          setMessage(dashboardFeedback, "", false);
        }
        offlineDescription.textContent =
          `Copie chiffrée à jour sur cet appareil (${offlineData.orders.length} demande(s)).`;
        offlineTools.hidden = false;
        offlineSetupForm.hidden = true;
        offlineActions.hidden = false;
      } else {
        renderOrders(orders);
        try {
          await prepareOfflineTools(orders);
        } catch (error) {
          offlineTools.hidden = false;
          offlineSetupForm.hidden = true;
          setMessage(offlineFeedback, error.message, true);
        }
        setMessage(dashboardFeedback, "", false);
      }
    } catch (error) {
      if (
        offlineContext &&
        (error.message.startsWith("Impossible de joindre Supabase") ||
          error.message.startsWith("Connecte-toi à Supabase") ||
          error.message.includes("(401)") ||
          error.message.includes("(403)"))
      ) {
        offlineMode = true;
        renderOrders(offlineData.orders);
        setMessage(
          dashboardFeedback,
          "Supabase est inaccessible. La copie locale reste disponible; synchronise quand la connexion revient.",
          true,
        );
      } else {
        setMessage(dashboardFeedback, error.message, true);
      }
      if (error.message.includes("(401)") || error.message.includes("(403)")) {
        sessionStorage.removeItem(sessionKey);
        loginPanel.hidden = false;
        if (!offlineContext) dashboard.hidden = true;
      }
    }
  }

  offlineOpenButton.addEventListener("click", () => {
    loginPanel.hidden = true;
    offlineLoginPanel.hidden = false;
    setMessage(offlineLoginFeedback, "", false);
  });

  onlineReturnButton.addEventListener("click", () => {
    offlineLoginPanel.hidden = true;
    loginPanel.hidden = false;
  });

  offlineLoginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setMessage(offlineLoginFeedback, "", false);
    const submit = offlineLoginForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const email = offlineLoginForm.elements.namedItem("email").value.trim();
      const passphrase = offlineLoginForm.elements.namedItem("passphrase").value;
      const context = await offlineApi.unlock(email, passphrase);
      if (!Array.isArray(context.data.orders)) {
        throw new Error("La copie hors ligne ne contient pas de demandes valides.");
      }
      if (
        !context.data.pendingUpdates ||
        typeof context.data.pendingUpdates !== "object"
      ) {
        context.data.pendingUpdates = {};
      }
      offlineContext = context;
      offlineData = context.data;
      offlineMode = true;
      offlineLoginForm.reset();
      offlineLoginPanel.hidden = true;
      loginPanel.hidden = true;
      dashboard.hidden = false;
      offlineTools.hidden = false;
      offlineSetupForm.hidden = true;
      offlineActions.hidden = false;
      offlineDescription.textContent =
        `Copie hors ligne déverrouillée (${offlineData.orders.length} demande(s)).`;
      renderOrders(offlineData.orders);
      setMessage(
        dashboardFeedback,
        "Mode hors ligne : les changements seront chiffrés sur cet appareil puis synchronisés après reconnexion.",
        false,
      );
      setMessage(offlineFeedback, "", false);
    } catch (error) {
      setMessage(offlineLoginFeedback, error.message, true);
    } finally {
      submit.disabled = false;
    }
  });

  offlineSetupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    setMessage(offlineFeedback, "", false);
    const passphrase = offlineSetupForm.elements.namedItem("passphrase").value;
    const confirmation = offlineSetupForm.elements.namedItem(
      "passphrase_confirmation",
    ).value;
    if (passphrase !== confirmation) {
      setMessage(offlineFeedback, "Les phrases secrètes ne correspondent pas.", true);
      return;
    }
    const session = getSession();
    if (!session) {
      setMessage(
        offlineFeedback,
        "Connecte-toi à Supabase avant de créer ou mettre à jour la copie hors ligne.",
        true,
      );
      return;
    }

    const submit = offlineSetupForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      if (await offlineApi.hasCache()) {
        offlineContext = await offlineApi.unlock(session.email, passphrase);
        offlineData = offlineContext.data;
        if (!Array.isArray(offlineData.orders)) {
          throw new Error("La copie hors ligne ne contient pas de demandes valides.");
        }
        if (
          !offlineData.pendingUpdates ||
          typeof offlineData.pendingUpdates !== "object"
        ) {
          offlineData.pendingUpdates = {};
        }
        const result = await synchronizePendingUpdates(serverOrders);
        renderOrders(result.orders);
        setMessage(
          dashboardFeedback,
          `Synchronisation : ${result.synced} changement(s) appliqué(s), ${result.conflicts} conflit(s) à vérifier.`,
          result.conflicts > 0,
        );
      } else {
        offlineData = {
          email: session.email.toLowerCase(),
          orders: serverOrders,
          pendingUpdates: {},
          updatedAt: new Date().toISOString(),
        };
        offlineContext = await offlineApi.create(
          session.email,
          passphrase,
          serverOrders,
        );
        await saveOfflineData();
        renderOrders(serverOrders);
        setMessage(
          dashboardFeedback,
          "Copie hors ligne chiffrée enregistrée sur cet appareil.",
          false,
        );
      }
      offlineSetupForm.reset();
      offlineSetupForm.hidden = true;
      offlineActions.hidden = false;
      offlineTools.hidden = false;
      offlineOpenButton.hidden = false;
      offlineDescription.textContent =
        `Copie chiffrée à jour sur cet appareil (${offlineData.orders.length} demande(s)).`;
      setMessage(offlineFeedback, "", false);
    } catch (error) {
      setMessage(offlineFeedback, error.message, true);
    } finally {
      submit.disabled = false;
    }
  });

  offlineSyncButton.addEventListener("click", async () => {
    setMessage(offlineFeedback, "", false);
    if (!offlineContext || !offlineData) {
      setMessage(
        offlineFeedback,
        "Connecte-toi en ligne puis déverrouille la copie chiffrée pour synchroniser.",
        true,
      );
      return;
    }
    if (!getSession()) {
      loginPanel.hidden = false;
      setMessage(
        loginFeedback,
        "Connecte-toi à Supabase pour envoyer les changements en attente.",
        true,
      );
      return;
    }
    offlineMode = false;
    await loadOrders();
  });

  offlineDeleteButton.addEventListener("click", async () => {
    if (
      !window.confirm(
        "Supprimer la copie chiffrée et tous les changements hors ligne de cet appareil ?",
      )
    ) {
      return;
    }
    try {
      await offlineApi.delete();
      offlineContext = null;
      offlineData = null;
      offlineMode = false;
      offlineOpenButton.hidden = true;
      offlineTools.hidden = true;
      if (getSession()) {
        await loadOrders();
        setMessage(offlineFeedback, "Copie locale supprimée.", false);
      } else {
        dashboard.hidden = true;
        loginPanel.hidden = false;
        setMessage(loginFeedback, "Copie locale supprimée.", false);
      }
    } catch (error) {
      setMessage(offlineFeedback, error.message, true);
    }
  });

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
    offlineMode = false;
    offlineContext = null;
    offlineData = null;
    dashboard.hidden = true;
    offlineTools.hidden = true;
    offlineLoginPanel.hidden = true;
    loginPanel.hidden = false;
    setMessage(loginFeedback, "Session fermée.", false);
    refreshOfflineAccessButton();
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
  } else {
    refreshOfflineAccessButton();
  }
})();

(() => {
  const config = window.SUPABASE_CONFIG || {};
  const feedback = document.querySelector("[data-form-feedback]");
  const requestForm = document.querySelector("[data-order-form]");
  const requestType = requestForm?.elements.namedItem("request_type");
  const depositNotice = document.querySelector("[data-deposit-notice]");
  const setupNotice = document.querySelector(".setup-notice");

  function isConfigured() {
    return /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.url || "")
      && Boolean(config.publishableKey)
      && !config.publishableKey.includes("YOUR_");
  }

  function setFeedback(message, state) {
    feedback.textContent = message;
    feedback.dataset.state = state;
    feedback.hidden = false;
  }

  function updateDepositNotice() {
    if (depositNotice && requestType) {
      depositNotice.hidden = requestType.value !== "precommande";
    }
  }

  if (setupNotice && isConfigured()) setupNotice.hidden = true;

  function requiredConfiguration() {
    if (!isConfigured()) {
      throw new Error("Les demandes en ligne ne sont pas encore activées. La boutique doit d’abord connecter son projet Supabase.");
    }
  }

  if (!requestForm || !feedback) return;

  requestType.addEventListener("change", updateDepositNotice);
  updateDepositNotice();

  requestForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    feedback.hidden = true;

    if (!requestForm.reportValidity()) return;
    if (requestForm.elements.namedItem("website").value.trim()) {
      setFeedback("Le formulaire n’a pas pu être validé. Vérifiez les champs et réessayez.", "error");
      return;
    }

    const submitButton = requestForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    submitButton.textContent = "Envoi en cours…";

    try {
      requiredConfiguration();
      const formData = new FormData(requestForm);
      const fileLink = formData.get("file_link").trim();
      if (fileLink && new URL(fileLink).protocol !== "https:") {
        throw new Error("Le lien du fichier doit commencer par HTTPS.");
      }

      const reference = crypto.randomUUID();
      const order = {
        id: reference,
        activity_slug: requestForm.dataset.activity,
        request_type: formData.get("request_type"),
        customer_name: formData.get("customer_name").trim(),
        email: formData.get("email").trim(),
        phone: formData.get("phone").trim(),
        quantity: Number(formData.get("quantity")),
        dimensions: formData.get("dimensions").trim() || null,
        project_details: formData.get("project_details").trim(),
        desired_date: formData.get("desired_date") || null,
        fulfillment: formData.get("fulfillment"),
        payment_preference: formData.get("payment_preference").trim() || null,
        file_link: fileLink || null,
        deposit_percent: formData.get("request_type") === "precommande" ? 60 : null,
        privacy_consent: formData.get("privacy_consent") === "on"
      };

      const response = await fetch(`${config.url}/rest/v1/orders`, {
        method: "POST",
        headers: {
          apikey: config.publishableKey,
          "Content-Type": "application/json",
          Prefer: "return=minimal"
        },
        body: JSON.stringify(order)
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`L’envoi a échoué (${response.status}). ${detail.slice(0, 180)}`);
      }

      requestForm.reset();
      updateDepositNotice();
      setFeedback(`Votre demande est enregistrée. Référence : ${reference.slice(0, 8).toUpperCase()}. La boutique vous recontactera pour le devis et les modalités de règlement.`, "success");
    } catch (error) {
      setFeedback(error.message || "Impossible d’envoyer la demande. Réessayez plus tard.", "error");
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Envoyer ma demande";
    }
  });
})();

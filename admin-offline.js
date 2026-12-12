(() => {
  const databaseName = "atelier-admin-offline";
  const storeName = "vault";
  const recordId = "primary";
  const iterations = 310000;

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(storeName, { keyPath: "id" });
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async function readEnvelope() {
    const database = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, "readonly");
        const request = transaction.objectStore(storeName).get(recordId);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error);
      });
    } finally {
      database.close();
    }
  }

  async function writeEnvelope(envelope) {
    const database = await openDatabase();
    try {
      await new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, "readwrite");
        transaction.objectStore(storeName).put(envelope);
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  }

  async function deleteEnvelope() {
    const database = await openDatabase();
    try {
      await new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, "readwrite");
        transaction.objectStore(storeName).delete(recordId);
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  }

  function toBase64(bytes) {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(
        ...bytes.subarray(offset, offset + 0x8000),
      );
    }
    return btoa(binary);
  }

  function fromBase64(value) {
    return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  }

  async function deriveKey(passphrase, salt) {
    const material = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(passphrase),
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }

  async function seal(data, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(JSON.stringify(data)),
    );
    return { iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)) };
  }

  async function hasCache() {
    return Boolean(await readEnvelope());
  }

  async function create(email, passphrase, orders) {
    if (!window.isSecureContext || !crypto.subtle) {
      throw new Error(
        "Le chiffrement hors ligne nécessite HTTPS ou une adresse localhost.",
      );
    }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKey(passphrase, salt);
    const data = {
      email: email.trim().toLowerCase(),
      orders,
      pendingUpdates: {},
      updatedAt: new Date().toISOString(),
    };
    const encrypted = await seal(data, key);
    await writeEnvelope({
      id: recordId,
      version: 1,
      salt: toBase64(salt),
      ...encrypted,
    });
    return { key, salt };
  }

  async function unlock(email, passphrase) {
    if (!window.isSecureContext || !crypto.subtle) {
      throw new Error(
        "Le chiffrement hors ligne nécessite HTTPS ou une adresse localhost.",
      );
    }
    const envelope = await readEnvelope();
    if (!envelope || envelope.version !== 1) {
      throw new Error("Aucune copie hors ligne compatible n’a été trouvée.");
    }
    const salt = fromBase64(envelope.salt);
    const key = await deriveKey(passphrase, salt);
    let data;
    try {
      const plaintext = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromBase64(envelope.iv) },
        key,
        fromBase64(envelope.ciphertext),
      );
      data = JSON.parse(new TextDecoder().decode(plaintext));
    } catch (error) {
      throw new Error("Phrase secrète incorrecte ou copie hors ligne illisible.");
    }
    if (data.email !== email.trim().toLowerCase()) {
      throw new Error("Cette copie hors ligne appartient à un autre compte.");
    }
    return { key, salt, data };
  }

  async function save(context, data) {
    const encrypted = await seal(data, context.key);
    await writeEnvelope({
      id: recordId,
      version: 1,
      salt: toBase64(context.salt),
      ...encrypted,
    });
  }

  window.AdminOffline = Object.freeze({
    create,
    delete: deleteEnvelope,
    hasCache,
    save,
    unlock,
  });
})();

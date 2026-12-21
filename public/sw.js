// Service worker minimal : uniquement les notifications push (pas de
// cache offline, hors scope ici) — jamais un `fetch` intercepté, jamais un
// fichier mis en cache par ce fichier lui-même. Reçoit le payload JSON
// envoyé par app/api/push-admin-paiement (title/body/url), affiche la
// notification, et ramène l'utilisateur sur l'app (onglet existant si
// déjà ouvert, sinon nouvel onglet) au clic.
//
// skipWaiting()/clients.claim() : une nouvelle version de ce fichier
// (un futur déploiement qui le modifierait) prend le contrôle dès son
// installation, sans attendre la fermeture de tous les onglets ouverts —
// jamais la cause réelle d'une app qui "ne s'ouvre plus" après déploiement
// (voir app/error.js/app/global-error.js pour ça : un chargement de chunk
// JS périmé), mais une double précaution gratuite pour que ce service
// worker lui-même reste toujours à jour. caches.delete() au démarrage :
// filet de sécurité contre tout cache qu'une version antérieure de ce
// fichier aurait pu créer (aucune ne le fait aujourd'hui) — sans effet
// tant qu'il n'existe réellement rien à nettoyer.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((noms) => Promise.all(noms.map((nom) => caches.delete(nom)))),
    ])
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Doka", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Doka";
  const options = {
    body: data.body || "",
    data: { url: data.url || "/admin" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/admin";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(url) && "focus" in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});

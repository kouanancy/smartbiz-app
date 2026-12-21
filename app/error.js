"use client";

import { useEffect } from "react";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";
import { estErreurChunkPerime, rechargerUneFoisSiChunkPerime } from "@/lib/chunkErrorRecovery";

// Limite d'erreur de segment (couvre tout ce qui est rendu DANS le layout
// racine, voir app/layout.js — AuthProvider reste monté au-dessus, donc
// toujours disponible ici via useAuth, contrairement à app/global-error.js,
// qui remplace le document entier et n'a donc accès à aucun contexte).
// Cible précisément le cas "onglet resté ouvert après un déploiement" (voir
// lib/chunkErrorRecovery.js) : rechargement automatique, une seule fois par
// onglet. Pour toute autre erreur, un simple écran avec un bouton
// recharger — jamais une page blanche sans recours.
export default function Error({ error, reset }) {
  const { business } = useAuth();
  const t = (key) => tBase(business?.langue, key);

  useEffect(() => {
    rechargerUneFoisSiChunkPerime(error);
  }, [error]);

  const chunkPerime = estErreurChunkPerime(error);

  return (
    <div className="sb-loading-screen" style={{ flexDirection: "column", gap: 16 }}>
      <p>{t(chunkPerime ? "errorBoundary.chunkMessage" : "errorBoundary.genericMessage")}</p>
      {!chunkPerime && (
        <button className="sb-btn sb-btn-primary" onClick={() => (reset ? reset() : window.location.reload())}>
          {t("errorBoundary.reload")}
        </button>
      )}
    </div>
  );
}

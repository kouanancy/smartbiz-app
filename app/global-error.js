"use client";

import { useEffect, useState } from "react";
import { t as tBase } from "@/lib/i18n";
import { estErreurChunkPerime, rechargerUneFoisSiChunkPerime } from "@/lib/chunkErrorRecovery";
import "./globals.css";

// Filet de sécurité ultime : capture une erreur dans app/layout.js lui-même
// (donc avant qu'AuthProvider n'existe) — doit redéclarer <html>/<body>
// (exigence Next.js pour global-error.js, qui remplace tout le document).
// Aucun contexte de l'app n'est disponible ici (pas de useAuth, pas de
// data-theme déjà posé) : langue devinée depuis le navigateur, thème
// depuis prefers-color-scheme, exactement une fois au montage — même
// principe que AuthProvider pour une boutique normale, en autonome.
export default function GlobalError({ error }) {
  const [langue] = useState(() => (typeof navigator !== "undefined" && navigator.language?.startsWith("en") ? "en" : "fr"));
  const t = (key) => tBase(langue, key);

  useEffect(() => {
    rechargerUneFoisSiChunkPerime(error);
    if (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      document.documentElement.setAttribute("data-theme", "dark");
    }
  }, [error]);

  const chunkPerime = estErreurChunkPerime(error);

  return (
    <html lang={langue}>
      <body>
        <div className="sb-loading-screen" style={{ flexDirection: "column", gap: 16 }}>
          <p>{t(chunkPerime ? "errorBoundary.chunkMessage" : "errorBoundary.genericMessage")}</p>
          {!chunkPerime && (
            <button className="sb-btn sb-btn-primary" onClick={() => window.location.reload()}>
              {t("errorBoundary.reload")}
            </button>
          )}
        </div>
      </body>
    </html>
  );
}

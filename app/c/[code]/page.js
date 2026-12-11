import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/boutiqueApi";
import { t as tBase } from "@/lib/i18n";

// Page publique courte (doka.ci/c/<code>) ouverte depuis le lien partagé
// par le bouton « Envoyer sur WhatsApp » de la confirmation de commande
// (components/Receipt.js) — volontairement HORS du groupe de routes
// app/(app), le seul endroit de l'app qui impose une session (voir son
// layout, app/(app)/layout.js : redirection vers /login si déconnecté) :
// cette page n'en hérite donc jamais, sans aucune configuration de
// middleware à ajouter (ce projet n'a d'ailleurs pas de middleware.js —
// l'authentification y est un simple contrôle côté client dans ce
// layout, jamais une vraie passerelle réseau).
//
// Toujours rendue côté serveur, jamais mise en cache (force-dynamic) :
// l'expiration à 30 jours et le remplacement du PDF à chaque nouvel envoi
// doivent être vus immédiatement, jamais une version figée.
export const dynamic = "force-dynamic";

const DUREE_SIGNATURE_SECONDES = 600;

// Seul chemin de lecture : lire_confirmation_publique(code) (security
// definer, voir supabase-confirmations-publiques-migration.sql), jamais
// une requête directe sur confirmations_publiques (RLS sans aucune
// policy pour anon) — et jamais une recherche/un intervalle, uniquement
// un code exact. cache() (React) évite un second aller-retour identique
// entre generateMetadata et le composant de page ci-dessous, tous deux
// appelés pour la même requête.
const lireConfirmation = cache(async (code) => {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) return null;
  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await supabase.rpc("lire_confirmation_publique", { p_code: code });
  if (error || !data || data.length === 0) return null;
  return data[0];
});

export async function generateMetadata({ params }) {
  const { code } = await params;
  const confirmation = await lireConfirmation(code);

  // Code inconnu ET code expiré renvoient tous deux `null` ci-dessus —
  // jamais de distinction ici non plus (voir lireConfirmation) : même
  // titre générique, toujours noindex.
  if (!confirmation) {
    return {
      title: "Lien indisponible — Doka",
      robots: { index: false, follow: false },
    };
  }

  const titre = `Confirmation de commande ${confirmation.numero}`;
  const images = confirmation.business_logo_url ? [{ url: confirmation.business_logo_url }] : [];
  return {
    title: `${titre} — ${confirmation.business_name}`,
    description: confirmation.business_name,
    // Jamais référencée par les moteurs de recherche : un lien personnel
    // envoyé à un seul client, pas une page de contenu public.
    robots: { index: false, follow: false },
    openGraph: {
      title: titre,
      description: confirmation.business_name,
      url: `/c/${code}`,
      type: "website",
      images,
    },
    twitter: {
      card: "summary",
      title: titre,
      description: confirmation.business_name,
      images,
    },
  };
}

export default async function ConfirmationPubliquePage({ params }) {
  const { code } = await params;
  const confirmation = await lireConfirmation(code);

  // Avant de connaître quoi que ce soit sur la boutique (code inconnu ou
  // expiré, jamais distingué) : texte fixe en français, comme
  // app/login/page.js dans la même situation (aucune boutique connue à
  // ce stade pour en déduire une langue).
  if (!confirmation) {
    const t = (key) => tBase("fr", key);
    return (
      <div className="sb-confirmation-publique-screen">
        <div className="sb-confirmation-publique-card sb-confirmation-publique-indisponible">
          <p>{t("confirmationPublique.lienIndisponible")}</p>
        </div>
      </div>
    );
  }

  const t = (key, vars) => tBase(confirmation.langue, key, vars);

  // Lien signé de courte durée (10 min — assez pour charger l'aperçu et
  // cliquer sur le téléchargement sans avoir à régénérer la page),
  // généré ici côté serveur avec la clé service_role : seul moyen
  // d'obtenir une URL temporaire vers un fichier d'un bucket privé pour
  // une visiteuse sans aucune session. Jamais le chemin pdf_path
  // lui-même exposé tel quel au navigateur.
  let lienTelechargement = null;
  const admin = supabaseAdmin();
  if (admin) {
    const { data } = await admin.storage
      .from("confirmations-pdf")
      .createSignedUrl(confirmation.pdf_path, DUREE_SIGNATURE_SECONDES);
    lienTelechargement = data?.signedUrl || null;
  }

  const titreConfirmation = t("confirmationPublique.confirmee", { numero: confirmation.numero });

  return (
    <div className="sb-confirmation-publique-screen">
      <div className="sb-confirmation-publique-card">
        <div className="sb-confirmation-publique-brand">
          {confirmation.business_logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- image distante d'une boutique quelconque, next/image exigerait de déclarer son domaine à l'avance
            <img src={confirmation.business_logo_url} alt={confirmation.business_name} />
          ) : (
            <div className="sb-confirmation-publique-logo-fallback">
              {(confirmation.business_name || "Doka").slice(0, 2).toUpperCase()}
            </div>
          )}
          <span className="sb-confirmation-publique-brand-name">{confirmation.business_name}</span>
        </div>

        <h1 className="sb-confirmation-publique-titre">{titreConfirmation}</h1>

        {lienTelechargement ? (
          <>
            <a className="sb-btn sb-btn-primary sb-confirmation-publique-telecharger" href={lienTelechargement}>
              {t("confirmationPublique.telechargerPdf")}
            </a>
            <div className="sb-confirmation-publique-apercu">
              <iframe src={lienTelechargement} title={titreConfirmation} />
            </div>
            <p className="sb-confirmation-publique-apercu-repli">{t("confirmationPublique.apercuIndisponible")}</p>
          </>
        ) : (
          <p>{t("confirmationPublique.lienIndisponible")}</p>
        )}

        <p className="sb-confirmation-publique-footer">{t("common.poweredBy")}</p>
      </div>
    </div>
  );
}

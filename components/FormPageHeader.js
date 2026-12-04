"use client";

import { ArrowLeft } from "lucide-react";

// En-tête partagé par chaque page de formulaire issue de la conversion
// des fenêtres flottantes contenant un champ de saisie (demande : "en-tête
// avec bouton retour et titre") -- même composition que le lien retour +
// <h1 class="sb-h1"> déjà posés à la main sur chaque page de détail de
// l'app, extraite ici pour ne pas la retaper sur chacune des pages de
// formulaire créées par cette conversion. `onBack` porte lui-même la
// vérification "saisie non enregistrée" le cas échéant (voir
// lib/confirmQuitter.js) -- ce composant ne fait qu'afficher le bouton.
export default function FormPageHeader({ title, subtitle, backLabel, onBack }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <button className="sb-back-link" onClick={onBack} type="button">
        <ArrowLeft size={15} /> {backLabel}
      </button>
      <h1 className="sb-h1">{title}</h1>
      {subtitle && <p className="sb-sub">{subtitle}</p>}
    </div>
  );
}

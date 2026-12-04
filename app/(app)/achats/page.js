"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, PackageSearch, Truck, Users } from "lucide-react";
import { useAuth } from "@/lib/AuthProvider";
import { t as tBase } from "@/lib/i18n";

// Carte "Achats et approvisionnement" (voir app/(app)/stock/page.js) —
// trois volets plutôt que la liste des réceptions affichée directement
// comme avant : Commandes fournisseurs et Fournisseurs (nouveaux), et
// Réceptions (déplacée sans changement vers app/(app)/achats/receptions/
// page.js). Même garde-fou que les autres pages du module : redirection
// si module_achats_actif devient faux après coup.
export default function AchatsChooserPage() {
  const { business } = useAuth();
  const router = useRouter();
  const t = (key, vars) => tBase(business?.langue, key, vars);

  useEffect(() => {
    if (business && !business.module_achats_actif) router.replace("/articles");
  }, [business, router]);

  if (!business?.module_achats_actif) return null;

  return (
    <div className="sb-page-detail">
      <button className="sb-back-link" onClick={() => router.push("/stock")}>
        <ArrowLeft size={15} /> {t("stock.backToLanding")}
      </button>

      <h1 className="sb-h1">{t("achats.title")}</h1>
      <p className="sb-sub">{t("achats.chooserSubtitle")}</p>

      <div className="sb-choice-grid">
        <Link href="/achats/commandes" className="sb-card sb-choice-card">
          <div className="sb-choice-card-icon">
            <PackageSearch size={20} />
          </div>
          <div className="sb-choice-card-title">{t("achats.cardCommandesTitle")}</div>
          <p className="sb-choice-card-desc">{t("achats.cardCommandesDesc")}</p>
          <span className="sb-btn sb-btn-ghost" style={{ marginTop: "auto" }}>
            {t("stock.cardOuvrir")} <ChevronRight size={14} />
          </span>
        </Link>
        <Link href="/achats/receptions" className="sb-card sb-choice-card">
          <div className="sb-choice-card-icon">
            <Truck size={20} />
          </div>
          <div className="sb-choice-card-title">{t("achats.cardReceptionsTitle")}</div>
          <p className="sb-choice-card-desc">{t("achats.cardReceptionsDesc")}</p>
          <span className="sb-btn sb-btn-ghost" style={{ marginTop: "auto" }}>
            {t("stock.cardOuvrir")} <ChevronRight size={14} />
          </span>
        </Link>
        <Link href="/achats/fournisseurs" className="sb-card sb-choice-card">
          <div className="sb-choice-card-icon">
            <Users size={20} />
          </div>
          <div className="sb-choice-card-title">{t("achats.cardFournisseursTitle")}</div>
          <p className="sb-choice-card-desc">{t("achats.cardFournisseursDesc")}</p>
          <span className="sb-btn sb-btn-ghost" style={{ marginTop: "auto" }}>
            {t("stock.cardOuvrir")} <ChevronRight size={14} />
          </span>
        </Link>
      </div>
    </div>
  );
}

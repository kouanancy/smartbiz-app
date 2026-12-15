"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, tronquerMilieuNom } from "@/lib/format";
import { OPERATEURS_MOBILE_MONEY } from "@/lib/constants";
import { t as tBase } from "@/lib/i18n";
import { remiseValide } from "@/lib/commandeRemise";
import ArticleSelect from "@/components/ArticleSelect";
import ClientSelect from "@/components/ClientSelect";
import ResumeCommandeTotaux from "@/components/ResumeCommandeTotaux";
import FormPageHeader from "@/components/FormPageHeader";

// "*" couvre déjà remise_montant (commandes.*) — revérifié ci-dessous à
// chaque enregistrement : un changement d'articles qui réduit la marge en
// dessous d'une remise déjà saisie est refusé avec le même message que la
// saisie initiale (voir lib/commandeRemise.js), avant même d'atteindre la
// contrainte commandes_remise_montant_check côté base, qui protège de
// toute façon si ce contrôle était contourné.
const COMMANDE_SELECT =
  "*, commande_lignes(id, article_id, quantite, prix_vente, prix_achat, frais_annexes, offert, articles(nom, unite))";

function totalAcompteVerse(commande) {
  return (commande.commande_acomptes || []).filter((a) => a.statut === "verse").reduce((s, a) => s + a.montant, 0);
}

// Remplace l'ancienne modale "Modifier" de app/(app)/commandes/[id]/page.js
// — logique de modification identique (validerEdition()/addEditLigne()/
// removeEditLigne()/stockDispoEdition()), en page complète.
export default function ModifierCommandePage() {
  const { business } = useAuth();
  const router = useRouter();
  const params = useParams();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const uniteLabel = (u) => t(`common.unites.${u || "unite"}`);
  const retourUrl = `/commandes/${params.id}`;

  const [commande, setCommande] = useState(undefined);
  const [clients, setClients] = useState([]);
  const [articles, setArticles] = useState([]);
  const [zones, setZones] = useState([]);

  const [clientId, setClientId] = useState("");
  const [lignes, setLignes] = useState([]);
  const [articleSel, setArticleSel] = useState("");
  const [qte, setQte] = useState(1);
  const [typeLivraison, setTypeLivraison] = useState("boutique");
  const [zoneLivraison, setZoneLivraison] = useState("");
  const [modePaiement, setModePaiement] = useState("livraison");
  const [operateur, setOperateur] = useState(OPERATEURS_MOBILE_MONEY[0]);
  const [payeTotalite, setPayeTotalite] = useState(false);
  const [initial, setInitial] = useState(null);
  const [saving, setSaving] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!business?.id || !params.id) return;
    let active = true;
    async function load() {
      const [commandeRes, clientsRes, articlesRes, zonesRes] = await Promise.all([
        supabase.from("commandes").select(COMMANDE_SELECT).eq("id", params.id).eq("business_id", business.id).maybeSingle(),
        supabase.from("clients").select("*").eq("business_id", business.id).order("nom"),
        supabase.from("articles").select("*").eq("business_id", business.id).order("nom"),
        supabase.from("zones_livraison").select("*").eq("business_id", business.id).order("zone"),
      ]);
      if (!active) return;
      const c = commandeRes.data || null;
      setCommande(c);
      setClients(clientsRes.data || []);
      setArticles(articlesRes.data || []);
      setZones(zonesRes.data || []);
      if (c) {
        const lignesInit = c.commande_lignes.map((l) => ({ articleId: l.article_id, quantite: l.quantite, offert: l.offert }));
        const zoneInit = c.livraison_zone || zonesRes.data?.[0]?.zone || "";
        const operateurInit = c.paiement_operateur || OPERATEURS_MOBILE_MONEY[0];
        setClientId(c.client_id);
        setLignes(lignesInit);
        setTypeLivraison(c.livraison_type);
        setZoneLivraison(zoneInit);
        setModePaiement(c.paiement_mode);
        setOperateur(operateurInit);
        setPayeTotalite(c.paye_totalite || false);
        setInitial({
          clientId: c.client_id,
          lignes: JSON.stringify(lignesInit),
          typeLivraison: c.livraison_type,
          zoneLivraison: zoneInit,
          modePaiement: c.paiement_mode,
          operateur: operateurInit,
          payeTotalite: c.paye_totalite || false,
        });
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id, params.id]);

  useEffect(() => {
    if (!commande) return;
    const estBoutiqueEnLigne = commande.source === "boutique_en_ligne";
    if (commande.statut !== "en_attente" || estBoutiqueEnLigne) router.replace(retourUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retourUrl dérive de params.id, stable pour ce montage
  }, [commande, router]);

  const dirty =
    !!initial &&
    (clientId !== initial.clientId ||
      JSON.stringify(lignes) !== initial.lignes ||
      typeLivraison !== initial.typeLivraison ||
      zoneLivraison !== initial.zoneLivraison ||
      modePaiement !== initial.modePaiement ||
      operateur !== initial.operateur ||
      payeTotalite !== initial.payeTotalite);

  function revenir() {
    if (dirty && !window.confirm(t("common.quitterSansEnregistrerConfirm"))) return;
    router.push(retourUrl);
  }

  function stockDispoEdition(articleId) {
    const art = articles.find((a) => a.id === articleId);
    if (!art) return 0;
    const dejaDansForm = lignes.filter((l) => l.articleId === articleId).reduce((s, l) => s + l.quantite, 0);
    return art.stock - dejaDansForm;
  }

  function addLigne() {
    if (!articleSel || qte < 1 || qte > stockDispoEdition(articleSel)) return;
    setLignes((prev) => {
      const existe = prev.find((l) => l.articleId === articleSel && !l.offert);
      if (existe) return prev.map((l) => (l === existe ? { ...l, quantite: l.quantite + qte } : l));
      return [...prev, { articleId: articleSel, quantite: qte, offert: false }];
    });
    setQte(1);
  }

  function removeLigne(articleId) {
    setLignes((prev) => prev.filter((l) => l.articleId !== articleId));
  }

  const articlesVendables = articles.filter((a) => a.actif !== false && a.prix_vente != null);
  const fraisLivraison = typeLivraison === "livraison" ? zones.find((z) => z.zone === zoneLivraison)?.frais || 0 : 0;
  const totalCa = lignes.reduce((s, l) => {
    const art = articles.find((a) => a.id === l.articleId);
    if (!art) return s;
    return s + (l.offert ? 0 : art.prix_vente) * l.quantite;
  }, 0);
  const totalMarge = lignes.reduce((s, l) => {
    const art = articles.find((a) => a.id === l.articleId);
    if (!art) return s;
    const prixVente = l.offert ? 0 : art.prix_vente;
    return s + (prixVente - art.prix_achat - (art.frais_annexes || 0)) * l.quantite;
  }, 0);

  async function valider() {
    if (lignes.length === 0 || !clientId) {
      setErreur(t("commandes.editRequireClientArticle"));
      return;
    }
    const fullLignes = lignes.map((l) => {
      const art = articles.find((a) => a.id === l.articleId);
      return {
        articleId: l.articleId,
        quantite: l.quantite,
        prix_vente: l.offert ? 0 : art.prix_vente,
        prix_achat: art.prix_achat,
        frais_annexes: art.frais_annexes || 0,
        offert: l.offert,
      };
    });
    const ca = fullLignes.reduce((s, l) => s + l.prix_vente * l.quantite, 0);
    const marge = fullLignes.reduce((s, l) => s + (l.prix_vente - l.prix_achat - l.frais_annexes) * l.quantite, 0);
    const acompteExistant = totalAcompteVerse(commande) > 0;

    if (acompteExistant && ca < totalAcompteVerse(commande)) {
      setErreur(t("commandes.editTotalInferieurAcomptesError"));
      return;
    }

    // Une remise déjà saisie (voir app/(app)/commandes/[id]/remise/page.js)
    // peut devenir trop élevée si ce changement d'articles réduit la
    // marge — même message que sa propre saisie, jamais la valeur de la
    // marge révélée. commande.remise_montant n'est jamais modifié par
    // cette page (seule la page Remise le fait) : seule la nouvelle marge
    // recalculée ci-dessus est comparée à la remise déjà en place.
    if (commande.remise_montant > 0 && !remiseValide({ remiseMontant: commande.remise_montant, marge })) {
      setErreur(t("commandes.remiseTropElevee"));
      return;
    }

    setErreur("");
    setSaving(true);
    try {
      const updatePayload = {
        client_id: clientId,
        ca,
        marge,
        livraison_type: typeLivraison,
        livraison_zone: typeLivraison === "livraison" ? zoneLivraison : null,
        livraison_frais: fraisLivraison,
      };
      if (!acompteExistant) {
        updatePayload.paiement_mode = modePaiement;
        updatePayload.paiement_operateur = modePaiement === "mobile_money" ? operateur : null;
        updatePayload.paye_totalite = payeTotalite;
      }
      const { error: commandeError } = await supabase.from("commandes").update(updatePayload).eq("id", commande.id);
      if (commandeError) throw commandeError;

      const { error: deleteError } = await supabase.from("commande_lignes").delete().eq("commande_id", commande.id);
      if (deleteError) throw deleteError;

      const { error: insertError } = await supabase.from("commande_lignes").insert(
        fullLignes.map((l) => ({
          commande_id: commande.id,
          article_id: l.articleId,
          quantite: l.quantite,
          prix_vente: l.prix_vente,
          prix_achat: l.prix_achat,
          frais_annexes: l.frais_annexes,
          offert: l.offert,
        }))
      );
      if (insertError) throw insertError;

      router.push(retourUrl);
    } catch (err) {
      setErreur(err.message || t("commandes.editGenericError"));
    } finally {
      setSaving(false);
    }
  }

  if (commande === undefined) return <p className="sb-sub">{t("common.loading")}</p>;
  if (commande === null) return <p className="sb-sub">{t("commandes.detailNotFound")}</p>;

  return (
    <div className="sb-page-form-lg">
      <FormPageHeader
        title={t("commandes.editModalTitle", { numero: commande.numero })}
        backLabel={t("commandes.detailBackToList")}
        onBack={revenir}
      />

      <div className="sb-card" style={{ maxWidth: 720 }}>
        <div className="sb-field" style={{ marginBottom: 16 }}>
          <label>{t("commandes.clienteLabel")}</label>
          <ClientSelect
            clients={clients}
            value={clientId}
            onChange={setClientId}
            placeholder={t("nouvelle.selectCliente")}
            emptyLabel={t("nouvelle.aucuneClienteTrouvee")}
            changerLabel={t("nouvelle.changerCliente")}
          />
        </div>

        <div className="sb-section-title" style={{ fontSize: 13 }}>{t("commandes.articlesTitle")}</div>
        <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div className="sb-field" style={{ flex: 2, minWidth: 160 }}>
            <label>{t("commandes.articleLabel")}</label>
            <ArticleSelect
              articles={articlesVendables}
              value={articleSel}
              onChange={setArticleSel}
              isDisabled={(a) => stockDispoEdition(a.id) < 1}
              placeholder={t("commandes.selectArticle")}
              emptyLabel={t("common.aucunResultatArticle")}
              getLabel={(a) => `${a.code} · ${tronquerMilieuNom(a.nom, 28)} — ${fmt(a.prix_vente)} ${t("commandes.dispoSuffix", { n: stockDispoEdition(a.id), unite: uniteLabel(a.unite) })}`}
            />
          </div>
          <div className="sb-field" style={{ flex: 0.5, minWidth: 70 }}>
            <label>{t("commandes.quantiteLabel")}</label>
            <input
              className="sb-input"
              type="number"
              min={1}
              max={articleSel ? stockDispoEdition(articleSel) : undefined}
              value={qte}
              onChange={(e) => setQte(Number(e.target.value))}
            />
          </div>
          <button className="sb-btn sb-btn-primary" onClick={addLigne} disabled={!articleSel || stockDispoEdition(articleSel) < 1}>
            <Plus size={14} /> {t("commandes.ajouter")}
          </button>
        </div>

        {lignes.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 16 }}>{t("commandes.aucunArticle")}</p>
        ) : (
          <div className="sb-table-scroll" style={{ marginBottom: 16 }}>
            <table className="sb-table">
              <thead>
                <tr>
                  <th>{t("commandes.articleLabel")}</th>
                  <th style={{ textAlign: "right" }}>{t("commandes.colQte")}</th>
                  <th style={{ textAlign: "right" }}>{t("commandes.colSousTotal")}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l, i) => {
                  const art = articles.find((a) => a.id === l.articleId);
                  return (
                    <tr key={i}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span className="sb-nom-tronque" title={art?.nom ?? ""} style={{ flex: 1, minWidth: 0 }}>
                            {art?.nom ? tronquerMilieuNom(art.nom) : "—"}
                          </span>
                          {l.offert && (
                            <span className="sb-badge sb-badge-amber" style={{ fontSize: 11, flexShrink: 0 }}>
                              🎁 {t("receipt.cadeauOffertBadge")}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="sb-mono" style={{ textAlign: "right" }}>
                        {l.quantite} {uniteLabel(art?.unite)}
                      </td>
                      <td className="sb-mono" style={{ textAlign: "right" }}>{fmt((l.offert ? 0 : art?.prix_vente || 0) * l.quantite)}</td>
                      <td>
                        <button className="sb-btn sb-btn-ghost" style={{ padding: "3px 6px" }} onClick={() => removeLigne(l.articleId)}>
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="sb-section-title" style={{ fontSize: 13 }}>{t("commandes.livraisonTitle")}</div>
        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <button className={`sb-btn ${typeLivraison === "boutique" ? "sb-btn-primary" : "sb-btn-ghost"}`} onClick={() => setTypeLivraison("boutique")}>
            {t("commandes.recuperationBoutique")}
          </button>
          <button
            className={`sb-btn ${typeLivraison === "livraison" ? "sb-btn-primary" : "sb-btn-ghost"}`}
            onClick={() => setTypeLivraison("livraison")}
            disabled={zones.length === 0}
          >
            {t("commandes.livraison")}
          </button>
        </div>
        {typeLivraison === "livraison" && (
          <div className="sb-field" style={{ marginBottom: 16 }}>
            <label>{t("commandes.zoneLivraisonLabel")}</label>
            <select className="sb-input" value={zoneLivraison} onChange={(e) => setZoneLivraison(e.target.value)}>
              {zones.map((z) => (
                <option key={z.id} value={z.zone}>{z.zone} — {fmt(z.frais)}</option>
              ))}
            </select>
          </div>
        )}

        {totalAcompteVerse(commande) === 0 && (
          <>
            <div className="sb-section-title" style={{ fontSize: 13 }}>{t("commandes.paiementTitle")}</div>
            <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
              <button className={`sb-btn ${modePaiement === "livraison" ? "sb-btn-primary" : "sb-btn-ghost"}`} onClick={() => setModePaiement("livraison")}>
                {t("commandes.paiementLivraison")}
              </button>
              <button className={`sb-btn ${modePaiement === "mobile_money" ? "sb-btn-primary" : "sb-btn-ghost"}`} onClick={() => setModePaiement("mobile_money")}>
                {t("commandes.mobileMoney")}
              </button>
            </div>
            {modePaiement === "mobile_money" && (
              <div className="sb-field" style={{ marginBottom: 14 }}>
                <label>{t("commandes.operateurLabel")}</label>
                <select className="sb-input" value={operateur} onChange={(e) => setOperateur(e.target.value)}>
                  {OPERATEURS_MOBILE_MONEY.map((op) => (
                    <option key={op} value={op}>{op}</option>
                  ))}
                </select>
              </div>
            )}
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 16, cursor: "pointer" }}>
              <input type="checkbox" checked={payeTotalite} onChange={(e) => setPayeTotalite(e.target.checked)} />
              {t("commandes.payeTotaliteLabel")}
            </label>
          </>
        )}

        <div style={{ marginBottom: 16 }}>
          <ResumeCommandeTotaux
            t={t}
            fmt={fmt}
            totalArticles={totalCa}
            fraisLivraison={fraisLivraison}
            dejaPaye={totalAcompteVerse(commande) === 0 && payeTotalite}
            margeReelle={totalMarge}
            toujoursAfficherFraisLivraison
            remiseMontant={commande.remise_montant || 0}
            remiseType={commande.remise_type}
            remiseValeur={commande.remise_valeur}
          />
        </div>

        {erreur && <p style={{ fontSize: 12, color: "var(--coral)", margin: "0 0 12px" }}>{erreur}</p>}

        <button
          className="sb-btn sb-btn-emerald sb-form-submit"
          onClick={valider}
          disabled={saving || lignes.length === 0 || !clientId}
        >
          <CheckCircle2 size={14} /> {saving ? t("commandes.saving") : t("commandes.saveEdits")}
        </button>
      </div>
    </div>
  );
}

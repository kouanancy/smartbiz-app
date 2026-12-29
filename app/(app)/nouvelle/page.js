"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Gift, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useAuth } from "@/lib/AuthProvider";
import { fmt as fmtBase, tronquerMilieuNom, dateLocale } from "@/lib/format";
import { OPERATEURS_MOBILE_MONEY, MODES_PAIEMENT_ACOMPTE } from "@/lib/constants";
import { t as tBase } from "@/lib/i18n";
import { calculerRemiseMontant, remiseValide } from "@/lib/commandeRemise";
import Receipt from "@/components/Receipt";
import ArticleSelect from "@/components/ArticleSelect";
import ClientSelect from "@/components/ClientSelect";
import ResumeCommandeTotaux from "@/components/ResumeCommandeTotaux";

export default function NouvelleCommandePage() {
  const { business, setBusiness } = useAuth();
  const fmt = (n) => fmtBase(n, business?.devise);
  const t = (key, vars) => tBase(business?.langue, key, vars);
  const uniteLabel = (u) => t(`common.unites.${u || "unite"}`);
  const [clients, setClients] = useState([]);
  const [articles, setArticles] = useState([]);
  const [zones, setZones] = useState([]);
  const [enAttenteParArticle, setEnAttenteParArticle] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const [mode, setMode] = useState("existant");
  const [clientId, setClientId] = useState("");
  const [nouveauNom, setNouveauNom] = useState("");
  const [nouveauAdresse, setNouveauAdresse] = useState("");
  const [nouveauEmail, setNouveauEmail] = useState("");
  const [nouveauTel, setNouveauTel] = useState("");
  const [erreurTel, setErreurTel] = useState(false);
  const [clientMsg, setClientMsg] = useState("");

  const [lignes, setLignes] = useState([]);
  const [articleSel, setArticleSel] = useState("");
  const [qte, setQte] = useState(1);

  // Cadeaux offerts (facultatif) : mêmes articles/stock que les articles
  // vendus ci-dessus, mais liste totalement séparée — jamais mélangés dans
  // le même tableau, pour ne jamais risquer de confondre les deux au
  // moment de construire la commande (voir valider()).
  const [lignesOffertes, setLignesOffertes] = useState([]);
  const [articleOffertSel, setArticleOffertSel] = useState("");
  const [qteOffert, setQteOffert] = useState(1);

  const [typeLivraison, setTypeLivraison] = useState("boutique");
  const [zoneLivraison, setZoneLivraison] = useState("");
  const [modePaiement, setModePaiement] = useState("livraison");
  const [operateur, setOperateur] = useState(OPERATEURS_MOBILE_MONEY[0]);
  // Payé en totalité : jamais déduit de modePaiement (choisir Mobile Money
  // ne marque plus automatiquement la commande comme payée) — seule cette
  // case le fait, et seulement quand l'acompte n'est pas utilisé (les deux
  // sont mutuellement exclusifs, voir acompteChecked ci-dessous).
  const [payeTotalite, setPayeTotalite] = useState(false);

  // Acompte : décochée par défaut. Cochée, elle masque la section Paiement
  // du bas (step4) — une commande avec acompte n'a ni mode de paiement
  // propre ni "payé en totalité", seul le reste à payer compte désormais.
  const [acompteChecked, setAcompteChecked] = useState(false);
  const [acompteMontant, setAcompteMontant] = useState("");
  const [acompteMode, setAcompteMode] = useState(MODES_PAIEMENT_ACOMPTE[0]);

  // Remise (voir lib/commandeRemise.js, README.md section Remise) —
  // affichée uniquement dans le récapitulatif (demande explicite : rien
  // d'autre dans le formulaire, ni la marge, ni la remise maximale
  // autorisée), jamais liée à module_achats_actif. "pourcentage" par
  // défaut : premier des deux choix, aucune signification particulière
  // tant que remiseValeur reste vide (calculerRemiseMontant renvoie alors
  // 0 quel que soit le type sélectionné).
  const [remiseType, setRemiseType] = useState("pourcentage");
  const [remiseValeur, setRemiseValeur] = useState("");

  // Commentaire (voir supabase-commande-commentaire-migration.sql) — note
  // libre facultative, jamais liée au reste du formulaire. La case
  // "Afficher sur la confirmation" ne peut être cochée que si le champ
  // n'est pas vide (ni uniquement des espaces) : elle se décoche
  // automatiquement dès que le texte est effacé, jamais l'inverse (cocher
  // la case ne fait jamais apparaître de texte). Même plafond que la
  // contrainte commandes_commentaire_longueur_check côté base (300
  // caractères), imposé ici par maxLength sur le <textarea> plutôt que
  // contrôlé après coup.
  const [commentaire, setCommentaire] = useState("");
  const [commentaireVisible, setCommentaireVisible] = useState(false);

  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    if (!business?.id) return;
    let active = true;
    async function load() {
      setLoading(true);
      const [clientsRes, articlesRes, zonesRes, enAttenteRes] = await Promise.all([
        supabase.from("clients").select("*").eq("business_id", business.id).eq("actif", true).order("nom"),
        // Un article désactivé ou sans prix de vente défini (voir
        // supabase-articles-actif-migration.sql et supabase-articles-
        // prix-vente-migration.sql) n'est ni vendable ni offrable : exclu
        // d'entrée de la recherche, pour les deux sections (vendus et
        // offerts, qui partagent cette même liste).
        supabase.from("articles").select("*").eq("business_id", business.id).eq("actif", true).not("prix_vente", "is", null).order("nom"),
        supabase.from("zones_livraison").select("*").eq("business_id", business.id).order("zone"),
        supabase
          .from("commande_lignes")
          .select("article_id, quantite, commandes!inner(business_id, statut)")
          .eq("commandes.business_id", business.id)
          .eq("commandes.statut", "en_attente"),
      ]);
      if (!active) return;
      setClients(clientsRes.data || []);
      setArticles(articlesRes.data || []);
      setZones(zonesRes.data || []);
      setZoneLivraison(zonesRes.data?.[0]?.zone ?? "");
      const parArticle = {};
      (enAttenteRes.data || []).forEach((l) => {
        parArticle[l.article_id] = (parArticle[l.article_id] || 0) + l.quantite;
      });
      setEnAttenteParArticle(parArticle);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [business?.id]);

  const numeroPrevu = `CMD-${String(business?.next_numero ?? 1).padStart(4, "0")}`;
  const clientSelectionne = clients.find((c) => c.id === clientId);
  const articleSelectionne = articles.find((a) => a.id === articleSel);
  const articleOffertSelectionne = articles.find((a) => a.id === articleOffertSel);

  // Vendus ET offerts puisent dans le même stock réel — un article ne peut
  // pas être à la fois "disponible pour la vente" et "disponible en
  // cadeau" au-delà de ce qu'il reste physiquement en stock.
  const stockDispo = (id) => {
    const art = articles.find((a) => a.id === id);
    const dejaVendu = lignes.filter((l) => l.articleId === id).reduce((s, l) => s + l.quantite, 0);
    const dejaOffert = lignesOffertes.filter((l) => l.articleId === id).reduce((s, l) => s + l.quantite, 0);
    return art ? art.stock - dejaVendu - dejaOffert : 0;
  };

  // Stock réel moins ce que les commandes déjà en attente de livraison
  // couvrent sur cet article — purement informatif, ne bloque pas la
  // sélection (seul le stock réel, via stockDispo, la limite).
  const stockTheorique = (id) => {
    const art = articles.find((a) => a.id === id);
    if (!art) return 0;
    return art.stock - (enAttenteParArticle[id] || 0);
  };

  function addLigne() {
    if (!articleSel || qte < 1 || qte > stockDispo(articleSel)) return;
    setLignes((prev) => {
      const existe = prev.find((l) => l.articleId === articleSel);
      if (existe) return prev.map((l) => (l.articleId === articleSel ? { ...l, quantite: l.quantite + qte } : l));
      return [...prev, { articleId: articleSel, quantite: qte }];
    });
    // Champ de recherche vidé (pas seulement la quantité) : prêt à taper
    // le nom du prochain article immédiatement, sans avoir à effacer
    // manuellement le nom de celui qu'on vient d'ajouter.
    setArticleSel("");
    setQte(1);
  }

  function removeLigne(id) {
    setLignes((prev) => prev.filter((l) => l.articleId !== id));
  }

  function addLigneOfferte() {
    if (!articleOffertSel || qteOffert < 1 || qteOffert > stockDispo(articleOffertSel)) return;
    setLignesOffertes((prev) => {
      const existe = prev.find((l) => l.articleId === articleOffertSel);
      if (existe) return prev.map((l) => (l.articleId === articleOffertSel ? { ...l, quantite: l.quantite + qteOffert } : l));
      return [...prev, { articleId: articleOffertSel, quantite: qteOffert }];
    });
    setArticleOffertSel("");
    setQteOffert(1);
  }

  function removeLigneOfferte(id) {
    setLignesOffertes((prev) => prev.filter((l) => l.articleId !== id));
  }

  const totalCa = lignes.reduce((s, l) => {
    const art = articles.find((a) => a.id === l.articleId);
    return s + art.prix_vente * l.quantite;
  }, 0);
  // Le CA n'inclut jamais les cadeaux (prix de vente 0 par construction,
  // voir valider()) — seul leur coût réel pèse sur la marge ci-dessous.
  const totalMargeReelle =
    lignes.reduce((s, l) => {
      const art = articles.find((a) => a.id === l.articleId);
      return s + (art.prix_vente - art.prix_achat - (art.frais_annexes || 0)) * l.quantite;
    }, 0) -
    lignesOffertes.reduce((s, l) => {
      const art = articles.find((a) => a.id === l.articleId);
      return s + (art.prix_achat + (art.frais_annexes || 0)) * l.quantite;
    }, 0);
  const fraisLivraison =
    typeLivraison === "livraison" ? zones.find((z) => z.zone === zoneLivraison)?.frais || 0 : 0;
  // % appliqué au total de la commande (articles + livraison, demande
  // explicite — jamais aux seuls articles), converti en F CFA et arrondi
  // au franc ; un montant direct est lui-même arrondi au franc. Même
  // fonction que la base (lib/commandeRemise.js, voir supabase-commande-
  // remise-migration.sql) — jamais un second calcul divergent.
  const remiseMontant = calculerRemiseMontant({ type: remiseType, valeur: remiseValeur, totalCommande: totalCa + fraisLivraison });
  // Refusée si >= marge (jamais révélée au commerçant), contrôlée ici
  // avant tout enregistrement puis à nouveau par la contrainte
  // commandes_remise_montant_check côté base (défense en profondeur,
  // jamais la seule protection) — voir valider().
  const remiseTropElevee = remiseMontant > 0 && !remiseValide({ remiseMontant, marge: totalMargeReelle });
  // Plafonné au total des ARTICLES NET de la remise (jamais totalCa +
  // fraisLivraison, ni le total brut) : les frais de livraison restent
  // toujours dus à la livraison, jamais avançables par un acompte (voir
  // README.md, section Acomptes). Supérieur à 0 et au plus égal à ce
  // reste net — un montant égal solde les articles dès la création,
  // c'est le cas attendu, pas une erreur ; un montant supérieur n'a plus
  // de sens puisqu'il n'y a rien d'autre à avancer.
  const totalArticlesNetRemise = Math.max(0, totalCa - remiseMontant);
  const acompteMontantValide =
    !acompteChecked || (Number(acompteMontant) > 0 && Number(acompteMontant) <= totalArticlesNetRemise);
  const peutValider =
    (lignes.length > 0 || lignesOffertes.length > 0) && !!clientId && !saving && acompteMontantValide && !remiseTropElevee;

  async function enregistrerClient() {
    if (!nouveauTel.trim()) {
      setErreurTel(true);
      return;
    }
    setErreurTel(false);
    const normTel = nouveauTel.replace(/\D/g, "");
    const doublon = clients.find((c) => c.telephone?.replace(/\D/g, "") === normTel);
    if (doublon) {
      setClientMsg(t("nouvelle.duplicatePhone", { nom: doublon.nom || t("nouvelle.autreCliente") }));
      return;
    }
    const { data, error } = await supabase
      .from("clients")
      .insert({
        business_id: business.id,
        nom: nouveauNom.trim(),
        telephone: nouveauTel.trim(),
        adresse: nouveauAdresse.trim() || null,
        email: nouveauEmail.trim() || null,
      })
      .select()
      .single();
    if (error) {
      setClientMsg(t("common.error", { message: error.message }));
      return;
    }
    setClients((prev) => [...prev, data].sort((a, b) => a.nom.localeCompare(b.nom)));
    setClientId(data.id);
    setMode("existant");
    setClientMsg(t("nouvelle.clienteSavedSuccess", { nom: data.nom || t("nouvelle.defaultClienteNom") }));
    setNouveauNom("");
    setNouveauAdresse("");
    setNouveauEmail("");
    setNouveauTel("");
  }

  async function valider() {
    setSaveError("");
    // Revérifié ici (en plus de disabled sur le bouton, voir peutValider) :
    // un double contrôle avant l'écriture plutôt qu'un seul au clic,
    // cohérent avec le reste de valider() qui ne fait confiance à aucun
    // état React pour la validation finale.
    if (remiseTropElevee) {
      setSaveError(t("commandes.remiseTropElevee"));
      return;
    }
    setSaving(true);
    try {
      const fullLignesVendues = lignes.map((l) => {
        const art = articles.find((a) => a.id === l.articleId);
        return {
          articleId: l.articleId,
          nom: art.nom,
          unite: art.unite,
          image_url: art.image_url,
          quantite: l.quantite,
          prix_vente: art.prix_vente,
          prix_achat: art.prix_achat,
          frais_annexes: art.frais_annexes || 0,
          offert: false,
        };
      });
      // prix_vente forcé à 0, quel que soit le prix catalogue de
      // l'article : c'est ce qui garantit qu'un cadeau n'augmente jamais
      // le CA tout en laissant son coût réel (prix_achat/frais_annexes,
      // inchangés) réduire la marge via les mêmes formules ci-dessous.
      const fullLignesOffertes = lignesOffertes.map((l) => {
        const art = articles.find((a) => a.id === l.articleId);
        return {
          articleId: l.articleId,
          nom: art.nom,
          unite: art.unite,
          image_url: art.image_url,
          quantite: l.quantite,
          prix_vente: 0,
          prix_achat: art.prix_achat,
          frais_annexes: art.frais_annexes || 0,
          offert: true,
        };
      });
      const fullLignes = [...fullLignesVendues, ...fullLignesOffertes];
      const ca = fullLignes.reduce((s, l) => s + l.prix_vente * l.quantite, 0);
      const marge = fullLignes.reduce(
        (s, l) => s + (l.prix_vente - l.prix_achat - l.frais_annexes) * l.quantite,
        0
      );
      const numero = numeroPrevu;
      // Acompte et paiement de la commande sont mutuellement exclusifs
      // (voir acompteChecked, la case juste en dessous de la livraison) :
      // avec un acompte, paiement_mode retombe sur sa valeur par défaut
      // ('livraison', affichée "Espèces") sans aucune signification
      // particulière — seul l'acompte lui-même (sa propre
      // commande_acomptes.mode_paiement, plus bas) compte pour cette
      // commande. payeTotalite ne peut jamais être vrai en même temps
      // qu'un acompte : la case "Payé en totalité" n'est même pas
      // affichée dans ce cas (voir le rendu plus bas).
      const payeTotaliteFinal = !acompteChecked && payeTotalite;

      const { data: commande, error: commandeError } = await supabase
        .from("commandes")
        .insert({
          business_id: business.id,
          numero,
          client_id: clientId,
          ca,
          marge,
          livraison_type: typeLivraison,
          livraison_zone: typeLivraison === "livraison" ? zoneLivraison : null,
          livraison_frais: fraisLivraison,
          paiement_mode: acompteChecked ? "livraison" : modePaiement,
          paiement_operateur: !acompteChecked && modePaiement === "mobile_money" ? operateur : null,
          paye_totalite: payeTotaliteFinal,
          remise_type: remiseMontant > 0 ? remiseType : null,
          remise_valeur: remiseMontant > 0 ? Number(remiseValeur) : null,
          remise_montant: remiseMontant,
          commentaire: commentaire.trim() || null,
          commentaire_visible: commentaire.trim() ? commentaireVisible : false,
        })
        .select()
        .single();
      if (commandeError) throw commandeError;

      const { error: lignesError } = await supabase.from("commande_lignes").insert(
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
      if (lignesError) throw lignesError;

      // Le stock n'est plus déduit ici : la commande démarre "en attente de
      // livraison" (statut par défaut en base) et ne touche au stock qu'au
      // moment où elle est marquée "Livrée" depuis la page Commandes.

      // Acompte saisi dès la création quand la case est cochée — la
      // commande elle-même reste créée même si cet acompte échoue (ex.
      // stock théorique déjà négatif sur un article, voir le trigger de
      // supabase-commande-acomptes-migration.sql) : seul un message
      // d'erreur prévient, rien ne bloque l'enregistrement de la commande.
      let acompteEnregistre = 0;
      if (acompteChecked) {
        const montantAcompte = Number(acompteMontant) || 0;
        const { error: acompteError } = await supabase.from("commande_acomptes").insert({
          commande_id: commande.id,
          business_id: business.id,
          montant: montantAcompte,
          mode_paiement: acompteMode,
        });
        if (acompteError) {
          window.alert(t("commandes.acompteError", { message: acompteError.message }));
        } else {
          acompteEnregistre = montantAcompte;
        }
      }

      const { data: updatedBusiness } = await supabase
        .from("businesses")
        .update({ next_numero: (business.next_numero || 1) + 1 })
        .eq("id", business.id)
        .select()
        .single();
      if (updatedBusiness) setBusiness(updatedBusiness);

      setEnAttenteParArticle((prev) => {
        const next = { ...prev };
        fullLignes.forEach((l) => {
          next[l.articleId] = (next[l.articleId] || 0) + l.quantite;
        });
        return next;
      });

      setReceipt({
        id: commande.id,
        numero,
        created_at: commande.created_at,
        client: clientSelectionne,
        lignes: fullLignes,
        ca,
        livraison_type: typeLivraison,
        livraison_zone: typeLivraison === "livraison" ? zoneLivraison : null,
        livraison_frais: fraisLivraison,
        paiement_mode: acompteChecked ? "livraison" : modePaiement,
        paiement_operateur: !acompteChecked && modePaiement === "mobile_money" ? operateur : null,
        paye_totalite: payeTotaliteFinal,
        acomptes: acompteEnregistre > 0 ? [{ montant: acompteEnregistre, mode_paiement: acompteMode, date_versement: new Date().toISOString().slice(0, 10), statut: "verse" }] : [],
        remise_type: remiseMontant > 0 ? remiseType : null,
        remise_valeur: remiseMontant > 0 ? Number(remiseValeur) : null,
        remise_montant: remiseMontant,
        commentaire: commentaire.trim() || null,
        commentaire_visible: commentaire.trim() ? commentaireVisible : false,
      });
      // Formulaire entièrement remis à son état initial pour la prochaine
      // saisie — la commande qui vient d'être enregistrée reste consultable
      // via le reçu qui s'ouvre juste après.
      setMode("existant");
      setClientId("");
      setNouveauNom("");
      setNouveauAdresse("");
      setNouveauEmail("");
      setNouveauTel("");
      setErreurTel(false);
      setClientMsg("");
      setLignes([]);
      setArticleSel("");
      setQte(1);
      setLignesOffertes([]);
      setArticleOffertSel("");
      setQteOffert(1);
      setTypeLivraison("boutique");
      setZoneLivraison(zones[0]?.zone ?? "");
      setModePaiement("livraison");
      setOperateur(OPERATEURS_MOBILE_MONEY[0]);
      setPayeTotalite(false);
      setAcompteChecked(false);
      setAcompteMontant("");
      setAcompteMode(MODES_PAIEMENT_ACOMPTE[0]);
      setRemiseType("pourcentage");
      setRemiseValeur("");
      setCommentaire("");
      setCommentaireVisible(false);
    } catch (err) {
      setSaveError(err.message || t("nouvelle.genericSaveError"));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="sb-sub">{t("common.loading")}</p>;

  return (
    <div className="sb-page-wide">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h1 className="sb-h1">{t("nouvelle.title")}</h1>
          <p className="sb-sub">{t("nouvelle.subtitle")}</p>
        </div>
        <div className="sb-badge sb-badge-emerald" style={{ fontSize: 12.5, padding: "6px 10px" }}>
          {t("nouvelle.numeroPrefix", { numero: numeroPrevu })}
        </div>
      </div>

      {saveError && <div className="sb-auth-error">{saveError}</div>}

      <div className="sb-split">
      <div className="sb-split-col-1">
      <div className="sb-card" style={{ marginBottom: 16 }}>
        <div className="sb-section-title">{t("nouvelle.step1")}</div>
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <button
            className={`sb-btn ${mode === "existant" ? "sb-btn-primary" : "sb-btn-ghost"}`}
            onClick={() => {
              setMode("existant");
              setClientMsg("");
            }}
          >
            {t("nouvelle.clienteExistante")}
          </button>
          <button
            className={`sb-btn ${mode === "nouveau" ? "sb-btn-primary" : "sb-btn-ghost"}`}
            onClick={() => {
              setMode("nouveau");
              setClientMsg("");
            }}
          >
            {t("nouvelle.nouvelleCliente")}
          </button>
        </div>

        {clientMsg && (
          <div className="sb-badge sb-badge-emerald" style={{ marginBottom: 12, fontSize: 12.5, padding: "6px 10px" }}>
            {clientMsg}
          </div>
        )}

        {mode === "existant" ? (
          clients.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--muted)" }}>{t("nouvelle.aucuneCliente")}</p>
          ) : (
            <>
              <div className="sb-field">
                <label>{t("nouvelle.clienteLabel")}</label>
                <ClientSelect
                  clients={clients}
                  value={clientId}
                  onChange={setClientId}
                  placeholder={t("nouvelle.selectCliente")}
                  emptyLabel={t("nouvelle.aucuneClienteTrouvee")}
                  changerLabel={t("nouvelle.changerCliente")}
                  nouveauClientLabel={t("nouvelle.nouvelleCliente")}
                  onNouveauClient={() => {
                    setMode("nouveau");
                    setClientMsg("");
                  }}
                />
              </div>
              {clientSelectionne && (
                <div className="sb-client-fiche">
                  <div>
                    <span>{t("nouvelle.telephoneFiche")}</span>
                    <strong>{clientSelectionne.telephone}</strong>
                  </div>
                  <div>
                    <span>{t("nouvelle.adresseFiche")}</span>
                    <strong>{clientSelectionne.adresse || "—"}</strong>
                  </div>
                  <div>
                    <span>{t("nouvelle.emailFiche")}</span>
                    <strong>{clientSelectionne.email || "—"}</strong>
                  </div>
                </div>
              )}
            </>
          )
        ) : (
          <div className="sb-form-grid">
            <div className="sb-field" style={{ gridColumn: "1 / 3" }}>
              <label>{t("nouvelle.nomLabel")}</label>
              <input
                className="sb-input"
                placeholder={t("nouvelle.nomPlaceholder")}
                value={nouveauNom}
                onChange={(e) => setNouveauNom(e.target.value)}
              />
            </div>
            <div className="sb-field" style={{ gridColumn: "1 / 3" }}>
              <label>{t("nouvelle.adresseLabel")}</label>
              <input
                className="sb-input"
                placeholder={t("nouvelle.adressePlaceholder")}
                value={nouveauAdresse}
                onChange={(e) => setNouveauAdresse(e.target.value)}
              />
            </div>
            <div className="sb-field">
              <label>{t("nouvelle.emailLabel")}</label>
              <input
                className="sb-input"
                placeholder={t("nouvelle.emailPlaceholder")}
                type="email"
                value={nouveauEmail}
                onChange={(e) => setNouveauEmail(e.target.value)}
              />
            </div>
            <div className="sb-field">
              <label>{t("nouvelle.telephoneLabel")}</label>
              <input
                className="sb-input"
                placeholder={t("nouvelle.telephonePlaceholder")}
                value={nouveauTel}
                onChange={(e) => {
                  setNouveauTel(e.target.value);
                  if (erreurTel) setErreurTel(false);
                }}
                style={erreurTel ? { borderColor: "var(--coral)" } : undefined}
              />
              <p style={{ fontSize: 11, color: erreurTel ? "var(--coral)" : "var(--muted)", margin: "5px 2px 0" }}>
                {erreurTel ? t("nouvelle.telephoneRequiredError") : t("nouvelle.telephoneHint")}
              </p>
            </div>
            <button
              className="sb-btn sb-btn-emerald"
              style={{ gridColumn: "1 / 3", justifyContent: "center" }}
              onClick={enregistrerClient}
            >
              <CheckCircle2 size={14} /> {t("nouvelle.saveCliente")}
            </button>
          </div>
        )}
      </div>

      <div className="sb-card" style={{ marginBottom: 16 }}>
        <div className="sb-section-title">{t("nouvelle.step2")}</div>
        {articles.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)" }}>
            {t("nouvelle.aucunArticlePrefix")} <Link href="/articles">{t("sidebar.nav.articles")}</Link>.
          </p>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div className="sb-field" style={{ flex: 2, minWidth: 160 }}>
                <label>{t("nouvelle.articleLabel")}</label>
                <ArticleSelect
                  articles={articles}
                  value={articleSel}
                  onChange={setArticleSel}
                  isDisabled={(a) => a.stock <= 0}
                  placeholder={t("nouvelle.selectArticle")}
                  emptyLabel={t("common.aucunResultatArticle")}
                  getLabel={(a) => `${a.code} · ${tronquerMilieuNom(a.nom, 28)} — ${fmt(a.prix_vente)} ${t("nouvelle.stockSuffix", { n: a.stock, unite: uniteLabel(a.unite) })}`}
                />
              </div>
              <div className="sb-field" style={{ flex: 0.5, minWidth: 70 }}>
                <label>{t("nouvelle.quantiteLabel")}</label>
                <input
                  className="sb-input"
                  type="number"
                  min={1}
                  max={articleSel ? stockDispo(articleSel) : undefined}
                  value={qte}
                  onChange={(e) => setQte(Number(e.target.value))}
                />
              </div>
              <button className="sb-btn sb-btn-primary" onClick={addLigne} disabled={!articleSel || stockDispo(articleSel) < 1}>
                <Plus size={14} /> {t("nouvelle.ajouter")}
              </button>
            </div>

            {articleSelectionne && (
              <div className="sb-preview-prix">
                <div>
                  <span>{t("nouvelle.prixVente")}</span>
                  <strong>{fmt(articleSelectionne.prix_vente)}</strong>
                </div>
                <div>
                  <span>{t("nouvelle.prixAchat")}</span>
                  <strong>{fmt(articleSelectionne.prix_achat)}</strong>
                </div>
                <div>
                  <span>{t("nouvelle.margeUnitaire")}</span>
                  <strong
                    style={{
                      color:
                        articleSelectionne.prix_vente - articleSelectionne.prix_achat - (articleSelectionne.frais_annexes || 0) >= 0
                          ? "var(--emerald)"
                          : "var(--coral)",
                    }}
                  >
                    {fmt(articleSelectionne.prix_vente - articleSelectionne.prix_achat - (articleSelectionne.frais_annexes || 0))}
                  </strong>
                </div>
              </div>
            )}

            {articleSelectionne && stockTheorique(articleSelectionne.id) <= 0 && (
              <div
                className="sb-badge sb-badge-amber"
                style={{ marginTop: 10, fontSize: 12, padding: "8px 12px", display: "flex", alignItems: "center", gap: 6 }}
              >
                <AlertTriangle size={13} />
                {/* Stock théorique à 0 ou moins a deux causes bien différentes :
                    des commandes en attente qui couvrent tout le stock réel
                    (avertissement "déjà commandé"), ou un article qui n'a tout
                    simplement aucun stock réel, sans jamais avoir été commandé
                    (ex. article tout juste créé à 0) — un tout autre message. */}
                {(enAttenteParArticle[articleSelectionne.id] || 0) > 0
                  ? t("nouvelle.dejaCommandeWarning")
                  : t("nouvelle.aucunStockWarning")}
              </div>
            )}

            {lignes.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 12 }}>{t("nouvelle.aucunArticleAjoute")}</p>
            ) : (
              <table className="sb-table sb-table-cards" style={{ marginTop: 14 }}>
                <thead>
                  <tr>
                    <th style={{ width: "30%" }}>{t("nouvelle.colArticle")}</th>
                    <th style={{ textAlign: "right" }}>{t("nouvelle.colPrixVente")}</th>
                    <th style={{ textAlign: "right" }}>{t("nouvelle.colPrixAchat")}</th>
                    <th style={{ textAlign: "right" }}>{t("nouvelle.colMarge")}</th>
                    <th style={{ textAlign: "right" }}>{t("nouvelle.colQte")}</th>
                    <th style={{ textAlign: "right" }}>{t("nouvelle.colSousTotal")}</th>
                    <th style={{ width: 36 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {lignes.map((l) => {
                    const art = articles.find((a) => a.id === l.articleId);
                    const margeUnitaire = art.prix_vente - art.prix_achat - (art.frais_annexes || 0);
                    return (
                      <tr key={l.articleId}>
                        <td className="sb-nom-tronque" title={art.nom} data-label={t("nouvelle.colArticle")}>{tronquerMilieuNom(art.nom)}</td>
                        <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("nouvelle.colPrixVente")}>{fmt(art.prix_vente)}</td>
                        <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("nouvelle.colPrixAchat")}>{fmt(art.prix_achat)}</td>
                        <td className="sb-mono" style={{ textAlign: "right", color: margeUnitaire >= 0 ? "var(--emerald)" : "var(--coral)" }} data-label={t("nouvelle.colMarge")}>
                          {fmt(margeUnitaire)}
                        </td>
                        <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("nouvelle.colQte")}>
                          {l.quantite} {uniteLabel(art.unite)}
                        </td>
                        <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("nouvelle.colSousTotal")}>{fmt(art.prix_vente * l.quantite)}</td>
                        <td data-label="">
                          <button className="sb-btn sb-btn-ghost" style={{ padding: "3px 6px" }} onClick={() => removeLigne(l.articleId)}>
                            <Trash2 size={12} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* Entièrement facultatif — aucun article n'y est ajouté par
                défaut, et aucune trace de cette section n'apparaît nulle
                part (confirmation, historique) tant qu'elle reste vide. */}
            <hr style={{ border: "none", borderTop: "1px solid var(--line)", margin: "18px 0 14px" }} />
            <div className="sb-section-title" style={{ fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
              <Gift size={14} /> {t("nouvelle.cadeauxTitle")}
            </div>
            <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "0 0 12px" }}>{t("nouvelle.cadeauxSub")}</p>

            <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div className="sb-field" style={{ flex: 2, minWidth: 160 }}>
                <label>{t("nouvelle.articleLabel")}</label>
                <ArticleSelect
                  articles={articles}
                  value={articleOffertSel}
                  onChange={setArticleOffertSel}
                  isDisabled={(a) => a.stock <= 0}
                  placeholder={t("nouvelle.selectArticle")}
                  emptyLabel={t("common.aucunResultatArticle")}
                  getLabel={(a) => `${a.code} · ${tronquerMilieuNom(a.nom, 28)} — ${t("nouvelle.stockSuffix", { n: a.stock, unite: uniteLabel(a.unite) })}`}
                />
              </div>
              <div className="sb-field" style={{ flex: 0.5, minWidth: 70 }}>
                <label>{t("nouvelle.quantiteLabel")}</label>
                <input
                  className="sb-input"
                  type="number"
                  min={1}
                  max={articleOffertSel ? stockDispo(articleOffertSel) : undefined}
                  value={qteOffert}
                  onChange={(e) => setQteOffert(Number(e.target.value))}
                />
              </div>
              <button className="sb-btn sb-btn-ghost" onClick={addLigneOfferte} disabled={!articleOffertSel || stockDispo(articleOffertSel) < 1}>
                <Gift size={14} /> {t("nouvelle.offrir")}
              </button>
            </div>

            {articleOffertSelectionne && (
              <div className="sb-preview-prix">
                <div>
                  <span>{t("nouvelle.coutCadeau")}</span>
                  <strong style={{ color: "var(--coral)" }}>
                    {fmt(articleOffertSelectionne.prix_achat + (articleOffertSelectionne.frais_annexes || 0))}
                  </strong>
                </div>
              </div>
            )}

            {articleOffertSelectionne && stockTheorique(articleOffertSelectionne.id) <= 0 && (
              <div
                className="sb-badge sb-badge-amber"
                style={{ marginTop: 10, fontSize: 12, padding: "8px 12px", display: "flex", alignItems: "center", gap: 6 }}
              >
                <AlertTriangle size={13} />
                {(enAttenteParArticle[articleOffertSelectionne.id] || 0) > 0
                  ? t("nouvelle.dejaCommandeWarning")
                  : t("nouvelle.aucunStockWarning")}
              </div>
            )}

            {lignesOffertes.length > 0 && (
              <table className="sb-table sb-table-cards" style={{ marginTop: 14 }}>
                <thead>
                  <tr>
                    <th style={{ width: "40%" }}>{t("nouvelle.colArticle")}</th>
                    <th style={{ textAlign: "right" }}>{t("nouvelle.colQte")}</th>
                    <th style={{ textAlign: "right" }}>{t("nouvelle.colCout")}</th>
                    <th style={{ width: 36 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {lignesOffertes.map((l) => {
                    const art = articles.find((a) => a.id === l.articleId);
                    const cout = art.prix_achat + (art.frais_annexes || 0);
                    return (
                      <tr key={l.articleId}>
                        <td data-label={t("nouvelle.colArticle")}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span className="sb-badge sb-badge-amber" style={{ flexShrink: 0 }}>
                              🎁 {t("nouvelle.offert")}
                            </span>
                            <span className="sb-nom-tronque" title={art.nom} style={{ flex: 1, minWidth: 0 }}>
                              {tronquerMilieuNom(art.nom)}
                            </span>
                          </div>
                        </td>
                        <td className="sb-mono" style={{ textAlign: "right" }} data-label={t("nouvelle.colQte")}>
                          {l.quantite} {uniteLabel(art.unite)}
                        </td>
                        <td className="sb-mono" style={{ textAlign: "right", color: "var(--coral)" }} data-label={t("nouvelle.colCout")}>
                          {fmt(cout * l.quantite)}
                        </td>
                        <td data-label="">
                          <button className="sb-btn sb-btn-ghost" style={{ padding: "3px 6px" }} onClick={() => removeLigneOfferte(l.articleId)}>
                            <Trash2 size={12} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>

      <div className="sb-card" style={{ marginBottom: 16 }}>
        <div className="sb-section-title">{t("nouvelle.step3")}</div>
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <button
            className={`sb-btn ${typeLivraison === "boutique" ? "sb-btn-primary" : "sb-btn-ghost"}`}
            onClick={() => setTypeLivraison("boutique")}
          >
            {t("nouvelle.recuperationBoutique")}
          </button>
          <button
            className={`sb-btn ${typeLivraison === "livraison" ? "sb-btn-primary" : "sb-btn-ghost"}`}
            onClick={() => setTypeLivraison("livraison")}
            disabled={zones.length === 0}
          >
            {t("nouvelle.livraison")}
          </button>
        </div>
        {typeLivraison === "livraison" ? (
          <div className="sb-field">
            <label>{t("nouvelle.zoneLivraisonLabel")}</label>
            <select className="sb-input" value={zoneLivraison} onChange={(e) => setZoneLivraison(e.target.value)}>
              {zones.map((z) => (
                <option key={z.id} value={z.zone}>
                  {z.zone} — {fmt(z.frais)}
                </option>
              ))}
            </select>
          </div>
        ) : zones.length === 0 ? (
          <p style={{ fontSize: 12.5, color: "var(--muted)", margin: 0 }}>
            {t("nouvelle.aucuneZonePrefix")} <Link href="/parametres">{t("sidebar.nav.parametres")}</Link>.
          </p>
        ) : (
          <p style={{ fontSize: 12.5, color: "var(--muted)", margin: 0 }}>{t("nouvelle.aucunFraisLivraison")}</p>
        )}
      </div>

      {/* Juste en dessous de la livraison, proposée dans les deux cas
          (boutique ou livraison) : cocher Acompte remplace entièrement la
          section Paiement du bas par le montant/mode de l'acompte — les
          deux sont mutuellement exclusifs (voir valider()). */}
      <div className="sb-card" style={{ marginBottom: 16 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={acompteChecked}
            onChange={(e) => {
              setAcompteChecked(e.target.checked);
              if (e.target.checked) setPayeTotalite(false);
            }}
          />
          {t("nouvelle.acompteCheckboxLabel")}
        </label>
        <p className="sb-sub" style={{ margin: "4px 0 0" }}>{t("nouvelle.acompteCheckboxSub")}</p>

        {acompteChecked && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
            <div className="sb-field" style={{ flex: 1, minWidth: 160 }}>
              <label>{t("nouvelle.acompteMontantLabel")}</label>
              <input
                className="sb-input"
                type="number"
                min={1}
                max={totalArticlesNetRemise}
                value={acompteMontant}
                onChange={(e) => setAcompteMontant(e.target.value)}
              />
              {!acompteMontantValide && (
                <p style={{ fontSize: 11, color: "var(--coral)", margin: "5px 2px 0" }}>{t("nouvelle.acompteMontantInvalide")}</p>
              )}
            </div>
            <div className="sb-field" style={{ flex: 1, minWidth: 160 }}>
              <label>{t("nouvelle.acompteModePaiementLabel")}</label>
              <select className="sb-input" value={acompteMode} onChange={(e) => setAcompteMode(e.target.value)}>
                {MODES_PAIEMENT_ACOMPTE.map((m) => (
                  <option key={m} value={m}>
                    {m === "especes" ? t("nouvelle.especes") : t("nouvelle.mobileMoney")}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {!acompteChecked && (
        <div className="sb-card" style={{ marginBottom: 16 }}>
          <div className="sb-section-title">{t("nouvelle.step4")}</div>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            <button
              className={`sb-btn ${modePaiement === "livraison" ? "sb-btn-primary" : "sb-btn-ghost"}`}
              onClick={() => setModePaiement("livraison")}
            >
              {t("nouvelle.paiementLivraison")}
            </button>
            <button
              className={`sb-btn ${modePaiement === "mobile_money" ? "sb-btn-primary" : "sb-btn-ghost"}`}
              onClick={() => setModePaiement("mobile_money")}
            >
              {t("nouvelle.mobileMoney")}
            </button>
          </div>
          {modePaiement === "mobile_money" && (
            <div className="sb-field" style={{ marginBottom: 14 }}>
              <label>{t("nouvelle.operateurLabel")}</label>
              <select className="sb-input" value={operateur} onChange={(e) => setOperateur(e.target.value)}>
                {OPERATEURS_MOBILE_MONEY.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
            </div>
          )}
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
            <input type="checkbox" checked={payeTotalite} onChange={(e) => setPayeTotalite(e.target.checked)} />
            {t("nouvelle.payeTotaliteLabel")}
          </label>
        </div>
      )}

      {/* Commentaire — section indépendante du reste du formulaire (voir
          supabase-commande-commentaire-migration.sql), sans aucun effet sur
          le récapitulatif ci-dessous, qui reste identique. */}
      <div className="sb-card" style={{ marginBottom: 16 }}>
        <div className="sb-section-title">{t("nouvelle.commentaireTitle")}</div>
        <div className="sb-field">
          <label>{t("nouvelle.commentaireLabel")}</label>
          <textarea
            className="sb-input"
            rows={3}
            maxLength={300}
            placeholder={t("nouvelle.commentairePlaceholder")}
            value={commentaire}
            onChange={(e) => {
              setCommentaire(e.target.value);
              if (!e.target.value.trim()) setCommentaireVisible(false);
            }}
          />
          <p style={{ fontSize: 11, color: "var(--text-faint)", textAlign: "right", margin: "4px 2px 0" }}>
            {commentaire.length}/300
          </p>
        </div>
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
            cursor: commentaire.trim() ? "pointer" : "not-allowed",
            opacity: commentaire.trim() ? 1 : 0.5,
          }}
        >
          <input
            type="checkbox"
            checked={commentaireVisible}
            disabled={!commentaire.trim()}
            onChange={(e) => setCommentaireVisible(e.target.checked)}
          />
          {t("nouvelle.commentaireVisibleLabel")}
        </label>
      </div>
      </div>

      <aside className="sb-split-aside">
      <div className="sb-card">
        <div className="sb-section-title">{t("nouvelle.resume")}</div>

        <div className="sb-recap-enrichi">
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-faint)", marginBottom: 4 }}>
              {t("nouvelle.clienteLabel")}
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>
              {clientSelectionne ? (
                clientSelectionne.nom
              ) : (
                <span style={{ color: "var(--muted)", fontWeight: 400 }}>{t("nouvelle.recapAucuneCliente")}</span>
              )}
            </div>
          </div>

          {lignes.length === 0 && lignesOffertes.length === 0 ? (
            <p className="sb-recap-vide">{t("nouvelle.recapVide")}</p>
          ) : (
            <>
              {lignes.length > 0 && (
                <div className="sb-recap-liste">
                  {lignes.map((l) => {
                    const art = articles.find((a) => a.id === l.articleId);
                    return (
                      <div className="sb-recap-ligne" key={l.articleId}>
                        <div className="sb-thumb-upload">{art.image_url && <img src={art.image_url} alt="" />}</div>
                        <span>{tronquerMilieuNom(art.nom, 22)}</span>
                        <span className="sb-recap-qte">× {l.quantite}</span>
                        <span className="sb-recap-prix">{fmt(art.prix_vente * l.quantite)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              {lignesOffertes.length > 0 && (
                <div className="sb-recap-liste">
                  {lignesOffertes.map((l) => {
                    const art = articles.find((a) => a.id === l.articleId);
                    return (
                      <div className="sb-recap-ligne" key={l.articleId}>
                        <div className="sb-thumb-upload">{art.image_url && <img src={art.image_url} alt="" />}</div>
                        <span>{tronquerMilieuNom(art.nom, 22)}</span>
                        <span className="sb-recap-qte">× {l.quantite}</span>
                        <span className="sb-badge sb-badge-amber" style={{ fontSize: 10, flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 3 }}>
                          <Gift size={10} /> {t("nouvelle.offert")}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
          <hr style={{ border: "none", borderTop: "1px solid var(--line)", margin: "0 0 14px" }} />
        </div>

        {/* Remise — n'apparaît que dans ce récapitulatif, jamais ailleurs
            dans le formulaire (ni la marge, ni la remise maximale
            autorisée, voir lib/commandeRemise.js) : valeur vide ou 0 =
            aucune remise, jamais liée à module_achats_actif. */}
        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <div className="sb-field" style={{ flex: "0 0 92px" }}>
            <label>{t("commandes.remiseLabel")}</label>
            <select className="sb-input" value={remiseType} onChange={(e) => setRemiseType(e.target.value)}>
              <option value="pourcentage">%</option>
              <option value="montant">{business?.devise || "FCFA"}</option>
            </select>
          </div>
          <div className="sb-field" style={{ flex: 1 }}>
            <label>&nbsp;</label>
            <input
              className="sb-input"
              type="number"
              min={0}
              placeholder="0"
              value={remiseValeur}
              onChange={(e) => setRemiseValeur(e.target.value)}
            />
          </div>
        </div>
        {remiseTropElevee && (
          <p style={{ fontSize: 11, color: "var(--coral)", margin: "-4px 2px 12px" }}>{t("commandes.remiseTropElevee")}</p>
        )}

        <ResumeCommandeTotaux
          t={t}
          fmt={fmt}
          totalArticles={totalCa}
          fraisLivraison={fraisLivraison}
          dejaPaye={!acompteChecked && payeTotalite}
          margeReelle={totalMargeReelle}
          toujoursAfficherFraisLivraison
          remiseMontant={remiseMontant}
          remiseType={remiseMontant > 0 ? remiseType : null}
          remiseValeur={remiseValeur}
        />

        {acompteChecked && (
          <div className="sb-recap-enrichi" style={{ marginTop: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0" }}>
              <span style={{ color: "var(--muted)" }}>
                {t("nouvelle.recapAcompteLabel")}
                <span style={{ fontSize: 11 }}> ({new Date().toLocaleDateString(dateLocale(business?.langue))})</span>
              </span>
              <span className="sb-mono">{fmt(Number(acompteMontant) || 0)}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 700, padding: "4px 0" }}>
              <span>{t("nouvelle.recapResteAPayerLabel")}</span>
              <span className="sb-mono" style={{ color: "var(--coral)" }}>{fmt(Math.max(0, totalArticlesNetRemise - (Number(acompteMontant) || 0)))}</span>
            </div>
          </div>
        )}

        <button className="sb-btn sb-btn-emerald sb-form-submit" style={{ marginTop: 14 }} disabled={!peutValider} onClick={valider}>
          <CheckCircle2 size={15} /> {saving ? t("nouvelle.enregistrement") : t("nouvelle.enregistrerConfirmer")}
        </button>
      </div>
      </aside>
      </div>

      {receipt && <Receipt commande={receipt} business={business} onClose={() => setReceipt(null)} />}
    </div>
  );
}

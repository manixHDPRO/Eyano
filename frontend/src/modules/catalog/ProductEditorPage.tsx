import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { buttonClassName } from "../../components/ui/button-styles";
import { fieldClassName } from "../../components/ui/form-styles";
import { Money } from "../../components/ui/Money";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchCategoryLeaves } from "../../lib/api/categories";
import {
  createProduct,
  deleteProduct,
  deleteProductPhoto,
  fetchProduct,
  updateProduct,
  uploadProductPhoto,
} from "../../lib/api/products";
import type { ProductDetail } from "../../lib/api/types";
import type { ProductStatus } from "../../lib/api/types";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { ProductBarcodePanel } from "../barcodes/ProductBarcodePanel";
import {
  isAcceptedPhotoType,
  PRODUCT_PHOTO_SOURCE_MAX_BYTES,
} from "./crop-image";
import { computeFinalPrice, formatUsd } from "./money";
import { ProductPhoto } from "./ProductPhoto";
import { ProductPhotoCropper } from "./ProductPhotoCropper";
import { PricingFormulaHint } from "../pricing/ProductPricingTimeline";
import { ProductStoreAuthorizations } from "./ProductStoreAuthorizations";
import { productStatusLabel, productStatusTone } from "./product-status";

type CropperSession = {
  source: string;
  fileName: string;
  owned: boolean;
};

export function ProductEditorPage() {
  const { id } = useParams();
  const isNew = id === "new" || !id;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast, confirm } = useToast();
  const { user } = useAuth();
  const canManage = hasPermission(user, "products.manage");
  const canDeleteProduct = hasPermission(user, "products.delete");
  const canPrintBarcodes = hasPermission(user, "barcodes.print");
  const readOnly = !canManage;
  const tariffEditable = isNew && canManage;

  const productQuery = useQuery({
    queryKey: ["product", id],
    queryFn: () => fetchProduct(id!),
    enabled: !isNew && Boolean(id),
  });
  const leavesQuery = useQuery({
    queryKey: ["category-leaves"],
    queryFn: fetchCategoryLeaves,
  });

  const [reference, setReference] = useState("");
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [brand, setBrand] = useState("");
  const [originCountry, setOriginCountry] = useState("");
  const [description, setDescription] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("0.00");
  const [officialPrice, setOfficialPrice] = useState("0.00");
  const [discountPercent, setDiscountPercent] = useState("0");
  const [alertThreshold, setAlertThreshold] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [cropper, setCropper] = useState<CropperSession | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!productQuery.data) {
      return;
    }
    const product = productQuery.data;
    setReference(product.reference);
    setName(product.name);
    setCategoryId(product.category.id);
    setBrand(product.brand ?? "");
    setOriginCountry(product.originCountry ?? "");
    setDescription(product.description ?? "");
    setPurchasePrice(product.purchasePrice.toFixed(2));
    setOfficialPrice(product.officialPrice.toFixed(2));
    setDiscountPercent(String(product.discountPercent));
    setAlertThreshold(product.alertThreshold === null ? "" : String(product.alertThreshold));
    setPhotoPreview(product.photoUrl);
  }, [productQuery.data]);

  useEffect(() => {
    return () => {
      if (photoPreview?.startsWith("blob:")) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  const finalPrice = useMemo(
    () => computeFinalPrice(Number.parseFloat(officialPrice) || 0, Number.parseFloat(discountPercent) || 0),
    [discountPercent, officialPrice],
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        reference,
        name,
        categoryId,
        brand: brand.trim() || null,
        originCountry: originCountry.trim() || null,
        description: description.trim() || null,
        ...(isNew
          ? {
              purchasePrice: Number.parseFloat(purchasePrice) || 0,
              officialPrice: Number.parseFloat(officialPrice) || 0,
              discountPercent: Number.parseFloat(discountPercent) || 0,
            }
          : {}),
        alertThreshold: alertThreshold.trim() === "" ? null : Number.parseInt(alertThreshold, 10),
      };
      const saved = isNew ? await createProduct(payload) : await updateProduct(id!, payload);
      if (photoFile) {
        return uploadProductPhoto(saved.id, photoFile);
      }
      return saved;
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      await queryClient.invalidateQueries({ queryKey: ["product", saved.id] });
      await queryClient.invalidateQueries({ queryKey: ["categories"] });
      setPhotoFile(null);
      pushToast({
        tone: "success",
        message: isNew ? "Article créé en brouillon." : "Fiche article enregistrée.",
      });
      navigate("/admin/products", { replace: true });
    },
    onError: (caught) => {
      pushToast({ tone: "error", message: formatApiErrorMessage(caught, "Enregistrement impossible.") });
    },
  });

  const statusMutation = useMutation({
    mutationFn: (status: ProductStatus) => updateProduct(id!, { status }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      await queryClient.invalidateQueries({ queryKey: ["product", saved.id] });
      pushToast({ tone: "success", message: `Statut : ${productStatusLabel(saved.status)}.` });
    },
    onError: (caught) => {
      pushToast({ tone: "error", message: formatApiErrorMessage(caught, "Changement de statut impossible.") });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteProduct(id!),
    onSuccess: async (removed) => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      pushToast({
        tone: "success",
        message: `Article ${removed.reference} supprimé définitivement.`,
      });
      navigate("/admin/products", { replace: true });
    },
    onError: (caught) => {
      pushToast({ tone: "error", message: formatApiErrorMessage(caught, "Suppression impossible.") });
    },
  });

  const photoMutation = useMutation({
    mutationFn: () => deleteProductPhoto(id!),
    onSuccess: async (saved) => {
      setPhotoFile(null);
      setPhotoPreview(null);
      await queryClient.invalidateQueries({ queryKey: ["product", saved.id] });
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      pushToast({ tone: "success", message: "Photo retirée." });
    },
    onError: (caught) => {
      pushToast({ tone: "error", message: formatApiErrorMessage(caught, "Impossible de retirer la photo.") });
    },
  });

  const replacePhotoMutation = useMutation({
    mutationFn: (file: File) => uploadProductPhoto(id!, file),
    onSuccess: async (saved) => {
      setPhotoFile(null);
      setPhotoPreview(saved.photoUrl);
      await queryClient.invalidateQueries({ queryKey: ["product", saved.id] });
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      pushToast({ tone: "success", message: "Visuel recadré et enregistré." });
    },
    onError: (caught) => {
      pushToast({ tone: "error", message: formatApiErrorMessage(caught, "Enregistrement du visuel impossible.") });
    },
  });

  function closeCropper() {
    setCropper((current) => {
      if (current?.owned) {
        URL.revokeObjectURL(current.source);
      }
      return null;
    });
  }

  function openCropper(source: string, fileName: string, owned: boolean) {
    setCropper((current) => {
      if (current?.owned) {
        URL.revokeObjectURL(current.source);
      }
      return { source, fileName, owned };
    });
  }

  function onPickFile(file: File | undefined) {
    if (!file) {
      return;
    }
    if (!isAcceptedPhotoType(file.type)) {
      pushToast({ tone: "error", message: "Formats acceptés : JPEG, PNG, WebP." });
      return;
    }
    if (file.size > PRODUCT_PHOTO_SOURCE_MAX_BYTES) {
      pushToast({ tone: "error", message: "L’image source dépasse 20 Mo." });
      return;
    }
    openCropper(URL.createObjectURL(file), file.name, true);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    if (readOnly) {
      return;
    }
    onPickFile(event.dataTransfer.files[0]);
  }

  async function recropCurrent() {
    if (!photoPreview) {
      return;
    }
    if (photoPreview.startsWith("blob:")) {
      openCropper(photoPreview, photoFile?.name ?? "visuel.jpg", false);
      return;
    }
    try {
      const response = await fetch(photoPreview);
      if (!response.ok) {
        throw new Error("Chargement du visuel impossible.");
      }
      const blob = await response.blob();
      openCropper(URL.createObjectURL(blob), "visuel.jpg", true);
    } catch (caught) {
      pushToast({
        tone: "error",
        message: caught instanceof Error ? caught.message : "Chargement du visuel impossible.",
      });
    }
  }

  function applyCrop(file: File) {
    closeCropper();
    if (photoPreview?.startsWith("blob:")) {
      URL.revokeObjectURL(photoPreview);
    }
    const preview = URL.createObjectURL(file);
    setPhotoFile(file);
    setPhotoPreview(preview);
    if (!isNew) {
      void replacePhotoMutation.mutateAsync(file);
    } else {
      pushToast({ tone: "info", message: "Cadrage prêt. Il sera envoyé à l’enregistrement de la fiche." });
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canManage) {
      return;
    }
    void saveMutation.mutateAsync();
  }

  const loadError = productQuery.isError
    ? formatApiErrorMessage(productQuery.error, "Fiche introuvable.")
    : leavesQuery.isError
      ? formatApiErrorMessage(leavesQuery.error, "Catégories indisponibles.")
      : null;

  const product = productQuery.data;
  const leaves = leavesQuery.data?.items ?? [];
  const catalogStockTotal = product ? productPhysicalStockTotal(product) : 0;
  const productHasStock = catalogStockTotal > 0;

  if (!isNew && productQuery.isLoading) {
    return <p className="py-16 text-center text-sm text-fg-muted">Ouverture de la fiche…</p>;
  }

  const submitDisabled = saveMutation.isPending || !categoryId || name.trim().length < 2;

  if (isNew) {
    return (
      <>
        <form className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 pb-4" onSubmit={onSubmit}>
          <BackLink />

          <header className="-mt-2">
            <h1 className="font-wide text-[1.75rem] leading-tight font-[650] tracking-[-0.01em] text-fg-strong sm:text-[2rem]">Nouveau produit</h1>
            <p className="mt-1.5 max-w-3xl text-[0.9375rem] leading-relaxed text-fg-muted">
              L&apos;article est créé en <strong className="font-semibold text-fg">brouillon</strong>. Vous
              activerez les boutiques et le statut sur la fiche une fois le contenu validé.
            </p>
          </header>

          {loadError ? <Alert tone="error">{loadError}</Alert> : null}
          {leaves.length === 0 && canManage ? (
            <Alert tone="info">
              Aucune feuille de catégorie.{" "}
              <Link to="/admin/categories" className="font-medium text-fg underline-offset-2 hover:underline">
                Créez d&apos;abord l&apos;arbre
              </Link>{" "}
              (famille + sous-catégorie).
            </Alert>
          ) : null}

          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 rounded-panel border border-line bg-surface p-5 sm:p-6">
            <EditorSection title="Identification" description="Référence, désignation et classement de l’article. Le code-barres est attribué à l’enregistrement.">
              <div className="grid gap-3 sm:grid-cols-2">
                <CompactField label="Référence interne *" htmlFor="product-ref" hint="2–32 caractères (A-Z, 0-9, tiret)">
                  <input
                    id="product-ref"
                    value={reference}
                    onChange={(event) => setReference(event.target.value.toUpperCase())}
                    className={`${editorFieldClassName} font-mono tracking-wide`}
                    placeholder="Ex. EYN-TIS-010"
                    required
                    minLength={2}
                    maxLength={32}
                    disabled={readOnly}
                  />
                </CompactField>
                <CompactField label="Code-barres" hint="Attribué automatiquement (Code 128) à l'enregistrement">
                  <input
                    className={`${editorFieldClassName} font-mono text-fg-subtle`}
                    disabled
                    placeholder="Génération automatique"
                    readOnly
                    value=""
                  />
                </CompactField>
                <CompactField label="Désignation *" htmlFor="product-name" className="sm:col-span-2">
                  <input
                    id="product-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    className={editorFieldClassName}
                    placeholder="Ex. Tissage Brésilien Deep Wave 24 pouces"
                    required
                    minLength={2}
                    maxLength={160}
                    disabled={readOnly}
                  />
                </CompactField>
                <CompactField label="Catégorie feuille *" htmlFor="product-category">
                  <select
                    id="product-category"
                    value={categoryId}
                    onChange={(event) => setCategoryId(event.target.value)}
                    className={editorFieldClassName}
                    required
                    disabled={readOnly}
                  >
                    <option value="">Choisir…</option>
                    {leaves.map((leaf) => (
                      <option key={leaf.id} value={leaf.id}>
                        {leaf.parentName ? `${leaf.parentName} · ${leaf.name}` : leaf.name}
                      </option>
                    ))}
                  </select>
                </CompactField>
                <CompactField label="Marque" htmlFor="product-brand">
                  <input
                    id="product-brand"
                    value={brand}
                    onChange={(event) => setBrand(event.target.value)}
                    className={editorFieldClassName}
                    placeholder="Ex. Eyano Gold"
                    maxLength={80}
                    disabled={readOnly}
                  />
                </CompactField>
                <CompactField label="Provenance" htmlFor="product-origin">
                  <input
                    id="product-origin"
                    value={originCountry}
                    onChange={(event) => setOriginCountry(event.target.value)}
                    className={editorFieldClassName}
                    placeholder="Ex. Chine"
                    maxLength={80}
                    disabled={readOnly}
                  />
                </CompactField>
                <CompactField label="Description" htmlFor="product-description" className="sm:col-span-2">
                  <textarea
                    id="product-description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    className={`${editorFieldClassName} min-h-24 resize-y py-2.5 leading-relaxed`}
                    maxLength={4000}
                    disabled={readOnly}
                    placeholder="Notes internes, variantes, conditionnement…"
                  />
                </CompactField>
              </div>
            </EditorSection>

            <EditorSection title="Visuel" description="Photo affichée au catalogue et en caisse. Glissez une image ou choisissez un fichier.">
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                  if (!readOnly) {
                    setDragOver(true);
                  }
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
                className={`flex flex-col gap-4 rounded-panel border-2 border-dashed p-4 transition-colors sm:flex-row sm:items-center ${
                  dragOver ? "border-ink bg-selected" : "border-line bg-sunken"
                }`}
              >
                <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded-control border border-line bg-surface">
                  <ProductPhoto url={photoPreview} name={name || "Article"} />
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={readOnly}
                  onChange={(event: ChangeEvent<HTMLInputElement>) => {
                    onPickFile(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-xs leading-relaxed text-fg-muted">
                    JPEG, PNG ou WebP — recadrage avant envoi, fichier final sous 2 Mo.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => fileInputRef.current?.click()}
                      className={buttonClassName({ variant: "secondary", size: "sm" })}
                    >
                      {photoPreview ? "Changer le visuel" : "Ajouter une photo"}
                    </button>
                    {photoPreview ? (
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => void recropCurrent()}
                        className={buttonClassName({ variant: "secondary", size: "sm" })}
                      >
                        Recadrer
                      </button>
                    ) : null}
                    {photoPreview ? (
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => {
                          if (photoPreview.startsWith("blob:")) {
                            URL.revokeObjectURL(photoPreview);
                          }
                          setPhotoFile(null);
                          setPhotoPreview(null);
                        }}
                        className={buttonClassName({ variant: "quiet", size: "sm" })}
                      >
                        Retirer
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </EditorSection>

            <EditorSection title="Tarification initiale" description={<><span className="block">Prix en USD. Le prix final applique la remise au prix officiel.</span><span className="mt-2 block"><PricingFormulaHint /></span></>}>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <CompactField label="Prix d'achat USD *" htmlFor="product-purchase">
                  <input
                    id="product-purchase"
                    type="number"
                    min={0}
                    step="0.01"
                    value={purchasePrice}
                    onChange={(event) => setPurchasePrice(event.target.value)}
                    className={`${editorFieldClassName} font-mono tabular-nums`}
                    disabled={!tariffEditable}
                    required
                  />
                </CompactField>
                <CompactField label="Prix officiel USD *" htmlFor="product-official">
                  <input
                    id="product-official"
                    type="number"
                    min={0}
                    step="0.01"
                    value={officialPrice}
                    onChange={(event) => setOfficialPrice(event.target.value)}
                    className={`${editorFieldClassName} font-mono tabular-nums`}
                    disabled={!tariffEditable}
                    required
                  />
                </CompactField>
                <CompactField label="Remise produit (%)" htmlFor="product-discount">
                  <input
                    id="product-discount"
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    value={discountPercent}
                    onChange={(event) => setDiscountPercent(event.target.value)}
                    className={`${editorFieldClassName} font-mono tabular-nums`}
                    disabled={!tariffEditable}
                  />
                </CompactField>
                <CompactField label="Seuil d'alerte stock" htmlFor="product-threshold" hint="Vide = défaut application">
                  <input
                    id="product-threshold"
                    type="number"
                    min={0}
                    value={alertThreshold}
                    onChange={(event) => setAlertThreshold(event.target.value)}
                    className={`${editorFieldClassName} font-mono tabular-nums`}
                    placeholder="100"
                    disabled={readOnly}
                  />
                </CompactField>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control bg-sunken px-4 py-3">
                <span className="text-[0.8125rem] font-medium text-fg-muted">Prix final unitaire</span>
                <Money usd={finalPrice} size="md" />
              </div>
            </EditorSection>

            <section className="mt-6 rounded-control bg-info-soft px-4 py-3 text-[0.8125rem] leading-relaxed text-fg">
              Après création : ouvrez les <strong className="font-medium text-fg-strong">boutiques autorisées</strong>{" "}
              sur la fiche, puis passez le statut en actif. Les prix historisés se modifient via Prix &amp; remises.
            </section>
          </div>
          <ProductPreviewCard name={name} reference={reference} brand={brand} photoUrl={photoPreview} finalPrice={finalPrice} officialPrice={Number.parseFloat(officialPrice) || 0} discountPercent={Number.parseFloat(discountPercent) || 0} />
          </div>

          {canManage ? (
            <ActionBar>
              <p className="mr-auto hidden text-[0.8125rem] text-fg-muted sm:block">L’article sera créé en brouillon.</p>
              <Link to="/admin/products" className={buttonClassName({ variant: "secondary" })}>
                Annuler
              </Link>
              <Button type="submit" disabled={submitDisabled} loading={saveMutation.isPending}>
                {saveMutation.isPending ? "Création…" : "Créer le brouillon"}
              </Button>
            </ActionBar>
          ) : null}
        </form>
        {cropper ? (
          <ProductPhotoCropper
            source={cropper.source}
            fileName={cropper.fileName}
            onCancel={closeCropper}
            onConfirm={applyCrop}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
    <form className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 pb-4" onSubmit={onSubmit}>
      <BackLink />

      <header className="-mt-2 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {product ? (
            <StatusBadge label={productStatusLabel(product.status)} tone={productStatusTone(product.status)} />
          ) : null}
          <span className="font-mono text-xs text-fg-muted">{reference || product?.reference}</span>
        </div>
        <h1 className="font-wide text-[1.75rem] leading-tight font-[650] tracking-[-0.01em] text-fg-strong sm:text-[2rem]">{name || product?.name || "Fiche article"}</h1>
        <p className="text-sm text-fg-muted">
          Modifiez l&apos;identité et le visuel ici. Les prix se gèrent dans{" "}
          <Link to="/admin/pricing" className="font-medium text-fg underline-offset-2 hover:underline">
            Prix &amp; remises
          </Link>
          ; cochez les boutiques autorisées ci-dessous.
        </p>
      </header>

      {loadError ? <Alert tone="error">{loadError}</Alert> : null}
      {leaves.length === 0 && canManage ? (
        <Alert tone="info">
          Aucune feuille de catégorie.{" "}
          <Link to="/admin/categories" className="font-medium text-fg underline-offset-2 hover:underline">
            Créez d&apos;abord l&apos;arbre
          </Link>
          .
        </Alert>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 rounded-panel border border-line bg-surface p-5 sm:p-6">
        <EditorSection title="Identité" description="Référence, libellé, classement et seuil d’alerte de stock de l’article.">
          <div className="grid gap-3 sm:grid-cols-2">
            <CompactField label="Référence *" htmlFor="product-ref" hint="2–32 caractères (A-Z, 0-9, tiret)">
              <input
                id="product-ref"
                value={reference}
                onChange={(event) => setReference(event.target.value.toUpperCase())}
                className={`${editorFieldClassName} font-mono tracking-wide`}
                required
                minLength={2}
                maxLength={32}
                disabled={readOnly}
              />
            </CompactField>
            <CompactField label="Libellé *" htmlFor="product-name">
              <input
                id="product-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                className={editorFieldClassName}
                required
                minLength={2}
                maxLength={160}
                disabled={readOnly}
              />
            </CompactField>
            <CompactField label="Catégorie feuille *" htmlFor="product-category" className="sm:col-span-2">
              <select
                id="product-category"
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                className={editorFieldClassName}
                required
                disabled={readOnly}
              >
                <option value="">Choisir…</option>
                {leaves.map((leaf) => (
                  <option key={leaf.id} value={leaf.id}>
                    {leaf.parentName ? `${leaf.parentName} · ${leaf.name}` : leaf.name}
                  </option>
                ))}
              </select>
            </CompactField>
            <CompactField label="Marque" htmlFor="product-brand">
              <input
                id="product-brand"
                value={brand}
                onChange={(event) => setBrand(event.target.value)}
                className={editorFieldClassName}
                maxLength={80}
                disabled={readOnly}
              />
            </CompactField>
            <CompactField label="Pays d&apos;origine" htmlFor="product-origin">
              <input
                id="product-origin"
                value={originCountry}
                onChange={(event) => setOriginCountry(event.target.value)}
                className={editorFieldClassName}
                maxLength={80}
                disabled={readOnly}
              />
            </CompactField>
            <CompactField label="Description" htmlFor="product-description" className="sm:col-span-2">
              <textarea
                id="product-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className={`${editorFieldClassName} min-h-28 resize-y py-2.5 leading-relaxed`}
                maxLength={4000}
                disabled={readOnly}
              />
            </CompactField>
            <CompactField label="Seuil d&apos;alerte stock" htmlFor="product-threshold" hint="Vide = seuil global application">
              <input
                id="product-threshold"
                type="number"
                min={0}
                value={alertThreshold}
                onChange={(event) => setAlertThreshold(event.target.value)}
                className={`${editorFieldClassName} font-mono tabular-nums`}
                placeholder="Défaut application"
                disabled={readOnly}
              />
            </CompactField>
          </div>
        </EditorSection>

        <EditorSection title="Visuel" description="Photo affichée au catalogue et en caisse. Glissez une image ou choisissez un fichier.">
          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!readOnly) {
                setDragOver(true);
              }
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={`flex flex-col gap-4 rounded-panel border-2 border-dashed p-4 transition-colors sm:flex-row sm:items-center ${
              dragOver ? "border-ink bg-selected" : "border-line bg-sunken"
            }`}
          >
            <div className="relative h-28 w-36 shrink-0 overflow-hidden rounded-control border border-line bg-surface">
              <ProductPhoto url={photoPreview} name={name || "Article"} />
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={readOnly}
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                onPickFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            {readOnly ? (
              <p className="text-xs text-fg-muted">Lecture seule</p>
            ) : (
              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-xs leading-relaxed text-fg-muted">
                  JPEG, PNG ou WebP — recadrage avant envoi, fichier final sous 2 Mo.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={buttonClassName({ variant: "secondary", size: "sm" })}
                  >
                    {photoPreview ? "Changer le visuel" : "Ajouter une photo"}
                  </button>
                  {photoPreview ? (
                    <button
                      type="button"
                      onClick={() => void recropCurrent()}
                      className={buttonClassName({ variant: "secondary", size: "sm" })}
                    >
                      Recadrer
                    </button>
                  ) : null}
                  {photoPreview ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (photoFile) {
                          if (photoPreview.startsWith("blob:")) {
                            URL.revokeObjectURL(photoPreview);
                          }
                          setPhotoFile(null);
                          setPhotoPreview(product?.photoUrl ?? null);
                          return;
                        }
                        void photoMutation.mutateAsync();
                      }}
                      className={buttonClassName({ variant: "quiet", size: "sm" })}
                    >
                      Retirer
                    </button>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </EditorSection>
      </div>
      <ProductPreviewCard name={name} reference={reference} brand={brand} photoUrl={photoPreview} finalPrice={finalPrice} officialPrice={Number.parseFloat(officialPrice) || 0} discountPercent={Number.parseFloat(discountPercent) || 0} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-panel border border-line bg-surface p-5">
          <h2 className="text-[1.0625rem] font-[650] text-fg-strong">Tarif courant</h2>
          <p className="mt-1 text-xs text-fg-muted">
            Lecture seule sur cette fiche — historique et mises à jour via Prix &amp; remises.
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <TarifStat label="Prix d'achat" value={formatUsd(Number.parseFloat(purchasePrice) || 0)} />
            <TarifStat label="Prix officiel" value={formatUsd(Number.parseFloat(officialPrice) || 0)} />
            <TarifStat label="Remise" value={`${discountPercent} %`} />
          </dl>
          <div className="mt-4 flex items-center justify-between rounded-control bg-sunken px-4 py-3">
            <span className="text-[0.8125rem] font-medium text-fg-muted">Prix final unitaire</span>
            <Money usd={finalPrice} size="md" />
          </div>
        </section>

        {product ? (
          <section className="rounded-panel border border-line bg-surface p-5">
            <h2 className="text-[1.0625rem] font-[650] text-fg-strong">Cycle de vie</h2>
            <p className="mt-1 text-xs text-fg-muted">Brouillon → actif → inactif / archivé</p>
            {canManage ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {product.status === "DRAFT" || product.status === "INACTIVE" ? (
                  <Button
                    type="button"
                    onClick={() => void statusMutation.mutateAsync("ACTIVE")}
                    disabled={statusMutation.isPending}
                  >
                    Activer
                  </Button>
                ) : null}
                {product.status === "ACTIVE" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => void statusMutation.mutateAsync("INACTIVE")}
                    disabled={statusMutation.isPending}
                  >
                    Désactiver
                  </Button>
                ) : null}
                {product.status !== "ARCHIVED" ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => void statusMutation.mutateAsync("ARCHIVED")}
                    disabled={statusMutation.isPending}
                  >
                    Archiver
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => void statusMutation.mutateAsync("DRAFT")}
                    disabled={statusMutation.isPending}
                  >
                    Rouvrir en brouillon
                  </Button>
                )}
              </div>
            ) : (
              <p className="mt-4 text-xs text-fg-muted">Consultation seule.</p>
            )}
          </section>
        ) : null}

        {product && canDeleteProduct ? (
          <section className="rounded-panel border border-danger/25 bg-danger-soft p-5">
            <h2 className="text-[1.0625rem] font-[650] text-danger">Suppression définitive</h2>
            <p className="mt-1 text-xs leading-relaxed text-danger">
              Réservée aux super administrateurs. Stock physique et réservé à zéro sur tout le réseau. Refusée si des
              ventes ou des réceptions / transferts / inventaires / sorties internes référencent encore l&apos;article.
            </p>
            {productHasStock ? (
              <div className="mt-3">
                <Alert tone="info">
                  Stock détecté : {product.stockOnHandTotal} disponible
                  {product.stockReservedTotal > 0
                    ? `, ${product.stockReservedTotal} réservé`
                    : null}{" "}
                  — la suppression est bloquée tant qu&apos;il reste des quantités.
                </Alert>
              </div>
            ) : (
              <Button
                type="button"
                variant="danger"
                className="mt-4"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  void (async () => {
                    const accepted = await confirm({
                      title: "Supprimer l'article",
                      message: `Supprimer définitivement « ${product.reference} — ${product.name} » ? Cette action est irréversible.`,
                      confirmLabel: "Supprimer",
                      tone: "danger",
                    });
                    if (accepted) {
                      void deleteMutation.mutateAsync();
                    }
                  })();
                }}
              >
                Supprimer l&apos;article
              </Button>
            )}
          </section>
        ) : null}
      </div>

      {product ? (
        <>
          <ProductBarcodePanel
            productId={product.id}
            name={product.name}
            reference={product.reference}
            price={product.finalPrice}
            barcode={product.barcode}
            canGenerate={canManage}
            canPrint={canPrintBarcodes}
          />
          <ProductStoreAuthorizations productId={product.id} canManage={canManage} />
        </>
      ) : null}

      {canManage ? (
        <ActionBar>
          <Link to="/admin/products" className={buttonClassName({ variant: "secondary" })}>
            Annuler
          </Link>
          <Button type="submit" disabled={submitDisabled} loading={saveMutation.isPending}>
            {saveMutation.isPending ? "Enregistrement…" : "Enregistrer la fiche"}
          </Button>
        </ActionBar>
      ) : null}
    </form>
      {cropper ? (
        <ProductPhotoCropper
          source={cropper.source}
          fileName={cropper.fileName}
          onCancel={closeCropper}
          onConfirm={applyCrop}
        />
      ) : null}
    </>
  );
}

function productPhysicalStockTotal(product: ProductDetail): number {
  return product.stockOnHandTotal + product.stockReservedTotal;
}

function TarifStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control border border-line bg-sunken px-3 py-2">
      <dt className="text-xs font-medium text-fg-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold tabular-nums text-fg-strong">{value}</dd>
    </div>
  );
}

function CompactField({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  const Tag = htmlFor ? "label" : "div";
  const required = label.trim().endsWith("*");
  const text = required ? label.trim().slice(0, -1).trim() : label;
  return (
    <Tag className={`block ${className ?? ""}`} htmlFor={htmlFor}>
      <span className="mb-1.5 block text-[0.8125rem] font-semibold text-fg">
        {text}
        {required ? (
          <span className="ml-0.5 text-danger" aria-hidden>
            *
          </span>
        ) : null}
      </span>
      {children}
      {hint ? <p className="mt-1.5 text-xs leading-snug text-fg-muted">{hint}</p> : null}
    </Tag>
  );
}

const editorFieldClassName = `${fieldClassName} w-full`;

/** Section de fiche : titre et explication à gauche, champs à droite sur grand écran. */
function EditorSection({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-6 grid gap-4 border-t border-line pt-6 first:mt-0 first:border-t-0 first:pt-0 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
      <div>
        <h2 className="text-[1.0625rem] font-[650] text-fg-strong">{title}</h2>
        {description ? <div className="mt-1.5 text-[0.8125rem] leading-relaxed text-fg-muted">{description}</div> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** Aperçu de l'article tel qu'il apparaîtra au catalogue et en caisse, mis à jour pendant la saisie. */
function ProductPreviewCard(props: {
  name: string;
  reference: string;
  brand: string;
  photoUrl: string | null;
  finalPrice: number;
  officialPrice: number;
  discountPercent: number;
}) {
  const hasDiscount = props.discountPercent > 0 && props.officialPrice > props.finalPrice;
  return (
    <aside className="lg:sticky lg:top-20" aria-label="Aperçu en caisse">
      <p className="mb-2 text-[0.8125rem] font-semibold text-fg-muted">Aperçu en caisse</p>
      <div className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="aspect-[4/3] w-full overflow-hidden border-b border-line">
          <ProductPhoto url={props.photoUrl} name={props.name || "Article"} />
        </div>
        <div className="p-4">
          <p className="font-mono text-[0.6875rem] text-fg-muted">{props.reference || "RÉFÉRENCE"}</p>
          <p className="mt-0.5 line-clamp-2 font-semibold text-fg-strong">{props.name || "Désignation de l’article"}</p>
          {props.brand ? <p className="text-xs text-fg-muted">{props.brand}</p> : null}
          <div className="mt-3 flex items-end justify-between gap-2 border-t border-line pt-3">
            <Money usd={props.finalPrice} size="md" />
            {hasDiscount ? (
              <span className="rounded-full bg-success-soft px-2 py-0.5 text-[0.6875rem] font-semibold text-success">
                −{props.discountPercent} %
              </span>
            ) : null}
          </div>
          {hasDiscount ? (
            <p className="mt-1 text-xs text-fg-muted line-through tabular-nums">{formatUsd(props.officialPrice)}</p>
          ) : null}
        </div>
      </div>
    </aside>
  );
}

function BackLink() {
  return (
    <Link
      to="/admin/products"
      className="inline-flex w-fit items-center gap-1.5 rounded-control text-[0.8125rem] font-medium text-fg-muted hover:text-fg-strong"
    >
      <svg className="size-4" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Catalogue des produits
    </Link>
  );
}

/** Barre d'actions collée en bas de l'écran pendant la saisie. */
function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-end gap-2 rounded-panel border border-line bg-surface p-3 shadow-float">
      {children}
    </div>
  );
}

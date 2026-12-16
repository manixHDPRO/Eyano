import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "../../components/ui/Button";
import { FormField } from "../../components/ui/FormField";
import { inputClassName } from "../../components/ui/form-styles";
import { Modal, ModalFooter } from "../../components/ui/Modal";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import {
  createInternalIssue,
  fetchInternalIssueCatalog,
  fetchInternalIssueLocations,
  submitInternalIssue,
} from "../../lib/api/internal-issues";
import type { InternalIssueReason, InternalIssueScopeType } from "../../lib/api/types";
import { locationKeyFromOption } from "./internal-issue-status";

const REASONS: Array<{ value: InternalIssueReason; label: string }> = [
  { value: "CLEANING", label: "Nettoyage de tissages" },
  { value: "MAINTENANCE", label: "Entretien" },
  { value: "INTERNAL_USE", label: "Utilisation interne" },
  { value: "DAMAGED", label: "Produits détériorés" },
  { value: "OTHER", label: "Autres" },
];

type InternalIssueCreateModalProps = {
  open: boolean;
  onClose: () => void;
};

export function InternalIssueCreateModal({ open, onClose }: InternalIssueCreateModalProps) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const locationsQuery = useQuery({
    queryKey: ["internal-issue-locations"],
    queryFn: fetchInternalIssueLocations,
    enabled: open,
  });

  const [locationKey, setLocationKey] = useState("");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [reasonCode, setReasonCode] = useState<InternalIssueReason>("CLEANING");
  const [reasonDetail, setReasonDetail] = useState("");

  const selectedLocation = useMemo(() => {
    const items = locationsQuery.data?.items ?? [];
    return items.find((row) => locationKeyFromOption(row) === locationKey);
  }, [locationsQuery.data, locationKey]);

  const scopeType: InternalIssueScopeType | undefined = selectedLocation?.scopeType;
  const warehouseId = selectedLocation?.warehouse?.id;
  const storeId = selectedLocation?.store?.id;

  const catalogQuery = useQuery({
    queryKey: ["internal-issue-catalog-modal", scopeType, warehouseId, storeId],
    queryFn: () =>
      fetchInternalIssueCatalog({
        scopeType: scopeType!,
        warehouseId,
        storeId,
        pageSize: 100,
      }),
    enabled: open && Boolean(scopeType && (warehouseId || storeId)),
  });

  useEffect(() => {
    const items = locationsQuery.data?.items ?? [];
    if (!locationKey && items.length > 0) {
      const store = items.find((row) => row.scopeType === "STORE") ?? items[0];
      setLocationKey(locationKeyFromOption(store));
    }
  }, [locationsQuery.data, locationKey]);

  useEffect(() => {
    const products = catalogQuery.data?.items ?? [];
    if (products.length === 0) {
      setProductId("");
      return;
    }
    const stillValid = products.some((row) => row.productId === productId);
    if (!stillValid) {
      setProductId(products[0].productId);
    }
  }, [catalogQuery.data, productId, locationKey]);

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!selectedLocation || !productId) {
        throw new Error("Tous les champs de la sortie interne sont requis.");
      }
      const qty = Number(quantity);
      if (!Number.isFinite(qty) || qty < 1) {
        throw new Error("Quantité invalide.");
      }
      const payload =
        selectedLocation.scopeType === "WAREHOUSE"
          ? {
              scopeType: "WAREHOUSE" as const,
              warehouseId: selectedLocation.warehouse!.id,
              productId,
              quantity: qty,
              reasonCode,
              reasonText: reasonDetail.trim() || undefined,
            }
          : {
              scopeType: "STORE" as const,
              storeId: selectedLocation.store!.id,
              productId,
              quantity: qty,
              reasonCode,
              reasonText: reasonDetail.trim() || undefined,
            };
      const created = await createInternalIssue(payload);
      return submitInternalIssue(created.id);
    },
    onSuccess: async (detail) => {
      await queryClient.invalidateQueries({ queryKey: ["internal-issues"] });
      await queryClient.invalidateQueries({ queryKey: ["internal-issues-summary"] });
      pushToast({
        tone: "success",
        message: `Demande ${detail.reference} transmise à la validation centrale.`,
      });
      onClose();
    },
    onError: (error) =>
      pushToast({ tone: "error", message: formatApiErrorMessage(error, "Création impossible.") }),
  });

  if (!open) {
    return null;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submitMutation.mutate();
  }

  return (
    <Modal
      title="Demander une sortie interne"
      description="La demande est transmise pour validation centrale. Le stock n’est déduit qu’après approbation."
      onClose={onClose}
      busy={submitMutation.isPending}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <FormField label="Établissement" htmlFor="issue-location">
          <select
            id="issue-location"
            value={locationKey}
            onChange={(event) => {
              setLocationKey(event.target.value);
              setProductId("");
            }}
            className={inputClassName}
          >
            {(locationsQuery.data?.items ?? []).map((option) => (
              <option key={locationKeyFromOption(option)} value={locationKeyFromOption(option)}>
                {option.scopeType === "WAREHOUSE"
                  ? `Entrepôt central · ${option.warehouse?.name}`
                  : option.store?.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField
          label="Article"
          htmlFor="issue-product"
          error={catalogQuery.isError ? formatApiErrorMessage(catalogQuery.error, "Impossible de charger les produits.") : null}
        >
          <select
            id="issue-product"
            value={productId}
            onChange={(event) => setProductId(event.target.value)}
            className={inputClassName}
            required
            disabled={catalogQuery.isLoading || (catalogQuery.data?.items.length ?? 0) === 0}
          >
            {catalogQuery.isLoading ? (
              <option value="">Chargement des produits…</option>
            ) : (catalogQuery.data?.items.length ?? 0) === 0 ? (
              <option value="">Aucun produit avec stock sur ce site</option>
            ) : null}
            {(catalogQuery.data?.items ?? []).map((product) => (
              <option key={product.productId} value={product.productId}>
                {product.reference} · {product.name} (disponible : {product.quantityAvailable})
              </option>
            ))}
          </select>
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Quantité" htmlFor="issue-qty">
            <input
              id="issue-qty"
              type="number"
              min={1}
              required
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              className={`${inputClassName} tabular-nums`}
            />
          </FormField>
          <FormField label="Motif" htmlFor="issue-reason">
            <select
              id="issue-reason"
              value={reasonCode}
              onChange={(event) => setReasonCode(event.target.value as InternalIssueReason)}
              className={inputClassName}
            >
              {REASONS.map((reason) => (
                <option key={reason.value} value={reason.value}>
                  {reason.label}
                </option>
              ))}
            </select>
          </FormField>
        </div>
        <FormField label="Précisions" htmlFor="issue-detail" optional>
          <input
            id="issue-detail"
            type="text"
            value={reasonDetail}
            onChange={(event) => setReasonDetail(event.target.value)}
            className={inputClassName}
          />
        </FormField>
        <ModalFooter>
          <Button variant="secondary" onClick={onClose} disabled={submitMutation.isPending}>
            Annuler
          </Button>
          <Button type="submit" loading={submitMutation.isPending}>
            Transmettre la demande
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { StatusBadge } from "../../components/StatusBadge";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { FormField } from "../../components/ui/FormField";
import { inputClassName } from "../../components/ui/form-styles";
import { Modal, ModalFooter } from "../../components/ui/Modal";
import { Metric, MetricStrip } from "../../components/ui/Money";
import { PageHeader } from "../../components/ui/PageHeader";
import { Table, TablePanel, Td, Th } from "../../components/ui/Table";
import { formatUsdAmount } from "../../lib/money/format-amount";
import { useToast } from "../../components/ui/Toast";
import {
  fetchCentralWarehouseDashboard,
  postCentralWarehouseAdjust,
  postCentralWarehouseReceive,
} from "../../lib/api/central-warehouse";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchSupplierOptions } from "../../lib/api/suppliers";
import { formatUsd } from "../catalog/money";
import { Pagination } from "../../components/ui/Pagination";
import { useClientPagination } from "../../lib/pagination/client-pagination";
import { usePermission } from "../auth/usePermission";

export function CentralWarehousePage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const canValidateReceipts = usePermission("receipts.validate");
  const canManageSuppliers = usePermission("suppliers.manage");
  const canReceive = canValidateReceipts || canManageSuppliers;
  const canAdjust = usePermission("stock.adjust");

  const dashboardQuery = useQuery({
    queryKey: ["central-warehouse"],
    queryFn: fetchCentralWarehouseDashboard,
  });

  const suppliersQuery = useQuery({
    queryKey: ["supplier-options"],
    queryFn: fetchSupplierOptions,
  });

  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [receiveForm, setReceiveForm] = useState({ productId: "", supplierId: "", quantity: "50", notes: "" });
  const [adjustForm, setAdjustForm] = useState({ productId: "", newQuantity: "0", notes: "" });

  const stockRows = dashboardQuery.data?.stockRows ?? [];
  const {
    page: stockPage,
    setPage: setStockPage,
    slice: pagedStockRows,
    totalPages: stockTotalPages,
    totalItems: stockTotalItems,
  } = useClientPagination(stockRows, 20);
  const suppliers = suppliersQuery.data?.items ?? [];

  useEffect(() => {
    if (stockRows[0] && !receiveForm.productId) {
      setReceiveForm((prev) => ({ ...prev, productId: stockRows[0]!.productId }));
      setAdjustForm((prev) => ({
        ...prev,
        productId: stockRows[0]!.productId,
        newQuantity: String(stockRows[0]!.quantity),
      }));
    }
    if (suppliers[0] && !receiveForm.supplierId) {
      setReceiveForm((prev) => ({ ...prev, supplierId: suppliers[0]!.id }));
    }
  }, [stockRows, suppliers, receiveForm.productId, receiveForm.supplierId]);

  const quantityByProduct = useMemo(() => new Map(stockRows.map((row) => [row.productId, row.quantity])), [stockRows]);

  const receiveMutation = useMutation({
    mutationFn: postCentralWarehouseReceive,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["central-warehouse"] });
      await queryClient.invalidateQueries({ queryKey: ["stock-levels"] });
      await queryClient.invalidateQueries({ queryKey: ["stock-movements"] });
      setShowReceiveModal(false);
      pushToast({ tone: "success", message: "Réception fournisseur enregistrée dans le stock entrepôt." });
    },
    onError: (error) => {
      pushToast({ tone: "error", message: formatApiErrorMessage(error, "Réception impossible.") });
    },
  });

  const adjustMutation = useMutation({
    mutationFn: postCentralWarehouseAdjust,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["central-warehouse"] });
      await queryClient.invalidateQueries({ queryKey: ["stock-levels"] });
      await queryClient.invalidateQueries({ queryKey: ["stock-movements"] });
      setShowAdjustModal(false);
      pushToast({ tone: "success", message: "Ajustement de stock entrepôt enregistré." });
    },
    onError: (error) => {
      pushToast({ tone: "error", message: formatApiErrorMessage(error, "Ajustement impossible.") });
    },
  });

  const errorMessage = dashboardQuery.isError
    ? formatApiErrorMessage(dashboardQuery.error, "Chargement de l’entrepôt central impossible.")
    : null;

  function onReceiveSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canReceive) {
      return;
    }
    receiveMutation.mutate({
      productId: receiveForm.productId,
      supplierId: receiveForm.supplierId,
      quantity: Number(receiveForm.quantity),
      notes: receiveForm.notes.trim() || undefined,
    });
  }

  function onAdjustSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canAdjust) {
      return;
    }
    adjustMutation.mutate({
      productId: adjustForm.productId,
      newQuantity: Number(adjustForm.newQuantity),
      notes: adjustForm.notes.trim(),
    });
  }

  const data = dashboardQuery.data;

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <PageHeader
        title="Entrepôt central"
        description="Approvisionnement central, valorisation et état du stock à l’entrepôt."
        actions={
          <>
            {canAdjust ? (
              <Button variant="secondary" onClick={() => setShowAdjustModal(true)}>
                Ajuster un stock
              </Button>
            ) : null}
            {canReceive ? (
              <Button onClick={() => setShowReceiveModal(true)}>Réception fournisseur</Button>
            ) : null}
          </>
        }
      />

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      {dashboardQuery.isLoading ? (
        <div className="flex flex-col gap-6" aria-busy="true">
          <div className="ey-skeleton h-28 rounded-panel" />
          <div className="ey-skeleton h-80 rounded-panel" />
        </div>
      ) : data ? (
        <>
          <MetricStrip label="Synthèse de l’entrepôt">
            <Metric
              label="Stock total"
              value={
                <>
                  {data.totalUnits.toLocaleString("fr-FR")} <span className="text-sm font-semibold text-fg-muted">u.</span>
                </>
              }
              hint={data.warehouse.name}
            />
            <Metric
              label="Valorisation au prix d’achat"
              value={
                <>
                  {formatUsdAmount(data.totalValuationUsd)}{" "}
                  <span className="text-sm font-semibold text-fg-muted">USD</span>
                </>
              }
              hint="Quantités × coût unitaire"
            />
            <Metric
              label="Références sous le seuil"
              value={data.lowStockCount.toLocaleString("fr-FR")}
              tone={data.lowStockCount > 0 ? "warn" : "default"}
              hint={data.lowStockCount > 0 ? "À réapprovisionner" : "Aucune alerte"}
            />
          </MetricStrip>

          <TablePanel
            title="État du stock"
            description={data.warehouse.name}
            footer={
              stockRows.length > 0 ? (
                <Pagination
                  page={stockPage}
                  totalPages={stockTotalPages}
                  totalItems={stockTotalItems}
                  onPageChange={setStockPage}
                  itemLabel="références"
                />
              ) : null
            }
          >
            {stockRows.length === 0 ? (
              <EmptyState title="Aucune référence en stock à l’entrepôt." compact />
            ) : (
              <Table minWidth="760px">
                <thead>
                  <tr>
                    <Th>Article</Th>
                    <Th numeric>Coût unitaire</Th>
                    <Th numeric>Quantité</Th>
                    <Th numeric>Valorisation</Th>
                    <Th>État</Th>
                  </tr>
                </thead>
                <tbody>
                  {pagedStockRows.map((row) => (
                    <tr key={row.productId}>
                      <Td>
                        <span className="block font-semibold text-fg-strong">{row.name}</span>
                        <span className="font-mono text-[0.6875rem] text-fg-muted">{row.reference}</span>
                      </Td>
                      <Td numeric>{formatUsd(row.purchasePriceUsd)}</Td>
                      <Td
                        numeric
                        className={`font-semibold ${row.isStockout ? "text-danger" : row.isLowStock ? "text-warn" : "text-fg-strong"}`}
                      >
                        {row.quantity.toLocaleString("fr-FR")}
                      </Td>
                      <Td numeric className="font-semibold text-fg-strong">
                        {formatUsd(row.valuationUsd)}
                      </Td>
                      <Td>
                        {row.isStockout ? (
                          <StatusBadge compact tone="danger" label="Rupture" />
                        ) : row.isLowStock ? (
                          <StatusBadge compact tone="warning" label={`Seuil ${row.alertThreshold}`} />
                        ) : (
                          <StatusBadge compact tone="success" label="Normal" />
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </TablePanel>
        </>
      ) : null}

      {showReceiveModal ? (
        <Modal
          title="Réception de marchandise"
          description="Entrée en stock à l’entrepôt central depuis un fournisseur."
          onClose={() => setShowReceiveModal(false)}
          busy={receiveMutation.isPending}
        >
          <form onSubmit={onReceiveSubmit} className="flex flex-col gap-4">
            <FormField label="Produit" htmlFor="cw-receive-product">
              <select
                id="cw-receive-product"
                required
                value={receiveForm.productId}
                onChange={(event) => setReceiveForm({ ...receiveForm, productId: event.target.value })}
                className={inputClassName}
              >
                {stockRows.map((row) => (
                  <option key={row.productId} value={row.productId}>
                    {row.reference} — {row.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Fournisseur" htmlFor="cw-receive-supplier">
              <select
                id="cw-receive-supplier"
                required
                value={receiveForm.supplierId}
                onChange={(event) => setReceiveForm({ ...receiveForm, supplierId: event.target.value })}
                className={inputClassName}
              >
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Quantité reçue" htmlFor="cw-receive-qty">
              <input
                id="cw-receive-qty"
                type="number"
                min={1}
                required
                value={receiveForm.quantity}
                onChange={(event) => setReceiveForm({ ...receiveForm, quantity: event.target.value })}
                className={`${inputClassName} tabular-nums`}
              />
            </FormField>
            <FormField label="Bon de livraison ou notes" htmlFor="cw-receive-notes" optional>
              <input
                id="cw-receive-notes"
                type="text"
                value={receiveForm.notes}
                onChange={(event) => setReceiveForm({ ...receiveForm, notes: event.target.value })}
                className={inputClassName}
              />
            </FormField>
            <ModalFooter>
              <Button variant="secondary" onClick={() => setShowReceiveModal(false)} disabled={receiveMutation.isPending}>
                Annuler
              </Button>
              <Button type="submit" loading={receiveMutation.isPending}>
                Valider l’entrée en stock
              </Button>
            </ModalFooter>
          </form>
        </Modal>
      ) : null}

      {showAdjustModal ? (
        <Modal
          title="Ajuster le stock de l’entrepôt"
          description="Saisissez la quantité réellement comptée. L’écart est tracé dans le grand livre."
          onClose={() => setShowAdjustModal(false)}
          busy={adjustMutation.isPending}
        >
          <form onSubmit={onAdjustSubmit} className="flex flex-col gap-4">
            <FormField label="Produit" htmlFor="cw-adjust-product">
              <select
                id="cw-adjust-product"
                required
                value={adjustForm.productId}
                onChange={(event) => {
                  const productId = event.target.value;
                  setAdjustForm({
                    ...adjustForm,
                    productId,
                    newQuantity: String(quantityByProduct.get(productId) ?? 0),
                  });
                }}
                className={inputClassName}
              >
                {stockRows.map((row) => (
                  <option key={row.productId} value={row.productId}>
                    {row.reference} — {row.name} (actuel : {row.quantity})
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Nouvelle quantité réelle" htmlFor="cw-adjust-qty">
              <input
                id="cw-adjust-qty"
                type="number"
                min={0}
                required
                value={adjustForm.newQuantity}
                onChange={(event) => setAdjustForm({ ...adjustForm, newQuantity: event.target.value })}
                className={`${inputClassName} tabular-nums`}
              />
            </FormField>
            <FormField label="Motif" htmlFor="cw-adjust-notes" hint="Obligatoire : il apparaît dans le journal d’audit.">
              <input
                id="cw-adjust-notes"
                type="text"
                required
                value={adjustForm.notes}
                onChange={(event) => setAdjustForm({ ...adjustForm, notes: event.target.value })}
                placeholder="Justification administrative"
                className={inputClassName}
              />
            </FormField>
            <ModalFooter>
              <Button variant="secondary" onClick={() => setShowAdjustModal(false)} disabled={adjustMutation.isPending}>
                Annuler
              </Button>
              <Button type="submit" loading={adjustMutation.isPending}>
                Enregistrer l’ajustement
              </Button>
            </ModalFooter>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { createTransfer, fetchTransferCatalog, fetchTransferDestinations } from "../../lib/api/transfers";
import { fetchWarehouses } from "../../lib/api/warehouses";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { Button } from "../../components/ui/Button";
import { FormField } from "../../components/ui/FormField";
import { fieldClassName, inputClassName } from "../../components/ui/form-styles";
import { Modal, ModalFooter } from "../../components/ui/Modal";

type TransferCreateModalProps = {
  onClose: () => void;
  onCreated: () => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
  onError: (message: string) => void;
};

type DraftLine = { productId: string; quantity: number };

function formatStoreLabel(store: { name: string; code: string; city: string | null }): string {
  const locality = store.city?.trim();
  return locality ? `${store.name} — ${locality} (${store.code})` : `${store.name} (${store.code})`;
}

export function TransferCreateModal({ onClose, onCreated, busy, setBusy, onError }: TransferCreateModalProps) {
  const destinationsQuery = useQuery({ queryKey: ["transfer-destinations"], queryFn: fetchTransferDestinations });
  const warehousesQuery = useQuery({ queryKey: ["warehouses"], queryFn: fetchWarehouses });

  const warehouses = warehousesQuery.data?.items ?? [];
  const stores = destinationsQuery.data?.items ?? [];

  const [warehouseId, setWarehouseId] = useState("");
  const [storeId, setStoreId] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);

  useEffect(() => {
    if (warehouses.length >= 1 && !warehouseId) {
      setWarehouseId(warehouses[0]!.id);
    }
  }, [warehouses, warehouseId]);

  useEffect(() => {
    if (stores.length >= 1 && !storeId) {
      setStoreId(stores[0]!.id);
    }
  }, [stores, storeId]);

  const catalogQuery = useQuery({
    queryKey: ["transfer-catalog-modal", storeId, warehouseId],
    queryFn: () => fetchTransferCatalog({ storeId, warehouseId }),
    enabled: Boolean(storeId && warehouseId),
    placeholderData: (previous) => previous,
  });

  const catalog = catalogQuery.data?.items ?? [];

  useEffect(() => {
    if (!storeId || !warehouseId || catalogQuery.isFetching || !catalogQuery.isSuccess) {
      return;
    }
    const items = catalogQuery.data?.items ?? [];
    if (items.length === 0) {
      setLines([]);
      return;
    }
    setLines((current) => {
      if (current.length === 0) {
        const first = items[0]!;
        return [
          {
            productId: first.productId,
            quantity: Math.min(10, Math.max(1, first.quantityAvailable)) || 1,
          },
        ];
      }
      const catalogIds = new Set(items.map((row) => row.productId));
      const allValid = current.every((line) => catalogIds.has(line.productId));
      if (allValid) {
        return current;
      }
      const first = items[0]!;
      return [
        {
          productId: first.productId,
          quantity: Math.min(10, Math.max(1, first.quantityAvailable)) || 1,
        },
      ];
    });
  }, [storeId, warehouseId, catalogQuery.isSuccess, catalogQuery.isFetching, catalogQuery.data]);

  function addLine() {
    const product = catalog.find((row) => !lines.some((line) => line.productId === row.productId)) ?? catalog[0];
    if (!product) {
      onError("Aucun article autorisé pour cette boutique.");
      return;
    }
    setLines((current) => [
      ...current,
      {
        productId: product.productId,
        quantity: Math.min(10, Math.max(1, product.quantityAvailable)) || 1,
      },
    ]);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!warehouseId || !storeId || lines.length === 0) {
      onError("Boutique, entrepôt et au moins un article sont obligatoires.");
      return;
    }
    for (const line of lines) {
      const product = catalog.find((row) => row.productId === line.productId);
      if (product && line.quantity > product.quantityAvailable) {
        onError(`Stock entrepôt insuffisant pour « ${product.name} » (dispo : ${product.quantityAvailable}).`);
        return;
      }
    }
    setBusy(true);
    onError("");
    try {
      await createTransfer({
        warehouseId,
        storeId,
        note: note.trim() || undefined,
        submitImmediately: true,
        items: lines.map((line) => ({
          productId: line.productId,
          quantityRequested: line.quantity,
        })),
      });
      onCreated();
      onClose();
    } catch (error) {
      onError(formatApiErrorMessage(error, "Création impossible."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Nouveau transfert"
      description="De l’entrepôt central vers une boutique. Le transfert est soumis à validation dès sa création."
      onClose={onClose}
      busy={busy}
      size="lg"
    >
      <form className="flex flex-col gap-5" onSubmit={(event) => void handleSubmit(event)}>
        <FormField label="Boutique destinataire" htmlFor="transfer-create-store">
          <select
            id="transfer-create-store"
            value={storeId}
            onChange={(event) => {
              setStoreId(event.target.value);
              setLines([]);
            }}
            className={inputClassName}
            required
          >
            {stores.map((store) => (
              <option key={store.id} value={store.id}>
                {formatStoreLabel(store)}
              </option>
            ))}
          </select>
        </FormField>

        <fieldset className="flex flex-col gap-2.5">
          <div className="flex items-end justify-between gap-2">
            <legend className="text-[0.8125rem] font-semibold text-fg">Articles à transférer</legend>
            <Button size="sm" variant="secondary" onClick={() => addLine()} disabled={!storeId || catalog.length === 0}>
              Ajouter un article
            </Button>
          </div>
          {catalogQuery.data?.total !== undefined && catalog.length > 0 ? (
            <p className="text-xs text-fg-muted">
              {catalogQuery.data.total} article(s) disponibles à l’entrepôt pour cette boutique.
            </p>
          ) : null}
          {lines.length > 0 ? (
            <div className="flex flex-col gap-2 rounded-panel border border-line bg-sunken p-2.5">
              {lines.map((line, index) => (
                <div key={`${line.productId}-${index}`} className="flex items-center gap-2">
                  <select
                    value={line.productId}
                    onChange={(event) =>
                      setLines((current) =>
                        current.map((row, i) => (i === index ? { ...row, productId: event.target.value } : row)),
                      )
                    }
                    className={`${fieldClassName} min-w-0 flex-1`}
                    disabled={!catalog.length}
                    aria-label={`Article ${index + 1}`}
                  >
                    {catalog.map((product) => (
                      <option key={product.productId} value={product.productId}>
                        {product.name} (disponible : {product.quantityAvailable})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={line.quantity}
                    onChange={(event) =>
                      setLines((current) =>
                        current.map((row, i) => (i === index ? { ...row, quantity: Number(event.target.value) } : row)),
                      )
                    }
                    className={`${fieldClassName} w-24 shrink-0 text-right tabular-nums`}
                    aria-label={`Quantité de l’article ${index + 1}`}
                  />
                  <button
                    type="button"
                    onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                    aria-label={`Retirer l’article ${index + 1}`}
                    className="grid size-10 shrink-0 place-items-center rounded-control text-fg-subtle hover:bg-danger-soft hover:text-danger"
                  >
                    <svg className="size-4" viewBox="0 0 16 16" fill="none" aria-hidden>
                      <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          {catalogQuery.isFetching && storeId ? (
            <p className="text-xs text-fg-muted">Chargement des articles autorisés…</p>
          ) : null}
          {catalogQuery.isError && storeId ? (
            <p className="text-xs font-medium text-danger" role="alert">
              {formatApiErrorMessage(catalogQuery.error, "Impossible de charger le catalogue pour cette boutique.")}
            </p>
          ) : null}
          {!catalogQuery.isFetching && !catalogQuery.isError && !catalog.length && storeId ? (
            <p className="rounded-control bg-warn-soft px-3 py-2 text-xs text-warn">
              Aucun article autorisé pour cette boutique n’a de stock disponible à l’entrepôt.
            </p>
          ) : null}
        </fieldset>

        <FormField label="Notes" htmlFor="transfer-create-notes" optional>
          <input
            id="transfer-create-notes"
            type="text"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            className={inputClassName}
          />
        </FormField>

        <ModalFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button type="submit" loading={busy} disabled={lines.length === 0 || !storeId}>
            {busy ? "Création…" : "Créer et soumettre"}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

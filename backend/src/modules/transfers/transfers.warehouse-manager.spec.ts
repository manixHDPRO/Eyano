import { ReferentialStatus } from "@prisma/client";
import type { AuthUser } from "../../common/types/auth-user";
import { TransfersService } from "./transfers.service";

function manager(permissions: string[]): AuthUser {
  return {
    id: "wm-1",
    email: "entrepot@eyano.test",
    firstName: "Patrick",
    lastName: "Ilunga",
    phone: null,
    status: "ACTIVE",
    role: { id: "r-wm", code: "WAREHOUSE_MANAGER", name: "Gestionnaire d'entrepôt" },
    permissions,
    stores: [],
    twoFactor: { enabled: false, required: false },
  };
}

function buildService() {
  const prisma = {
    store: {
      findMany: jest.fn().mockResolvedValue([
        { id: "s1", code: "BTQ-20", name: "Boutique 20", city: null },
        { id: "s2", code: "BTQ-50", name: "Boutique 50", city: null },
      ]),
      findUnique: jest.fn().mockResolvedValue({ id: "s2", status: ReferentialStatus.ACTIVE }),
    },
    warehouse: {
      findUnique: jest.fn().mockResolvedValue({ id: "w1", status: ReferentialStatus.ACTIVE }),
      findMany: jest.fn().mockResolvedValue([{ id: "w1" }]),
    },
    transfer: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
  };
  const access = {
    loadContext: jest.fn().mockResolvedValue({ isGlobalScope: false, storeIds: [], stores: [], permissions: [], roleCode: "WAREHOUSE_MANAGER" }),
  };
  const service = new TransfersService(prisma as never, access as never, {} as never, {} as never, {} as never, {} as never);
  return { service, prisma };
}

describe("Transferts : gestionnaire d'entrepôt", () => {
  it("avec la permission de création, il voit toutes les boutiques actives comme destinations", async () => {
    const { service, prisma } = buildService();
    const result = await service.destinations(manager(["transfers.create", "transfers.prepare_ship"]));

    expect(result.items.map((store) => store.code)).toEqual(["BTQ-20", "BTQ-50"]);
    expect(prisma.store.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { status: ReferentialStatus.ACTIVE } }));
    expect(prisma.transfer.findMany).not.toHaveBeenCalled();
  });

  it("sans cette permission, il garde les seules boutiques déjà desservies", async () => {
    const { service, prisma } = buildService();
    await service.destinations(manager(["transfers.prepare_ship"]));

    expect(prisma.store.findMany).not.toHaveBeenCalled();
  });

  it("peut créer vers une boutique qui ne lui est pas affectée (aucun refus de périmètre)", async () => {
    const { service } = buildService();
    const assertCanMutateStore = (service as unknown as { assertCanMutateStore: (a: AuthUser, s: string) => Promise<void> })
      .assertCanMutateStore.bind(service);

    await expect(assertCanMutateStore(manager(["transfers.create"]), "s2")).resolves.toBeUndefined();
    await expect(assertCanMutateStore(manager(["transfers.prepare_ship"]), "s2")).rejects.toMatchObject({ status: 403 });
  });
});

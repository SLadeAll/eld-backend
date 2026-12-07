import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RuleViolation } from "../shipment-rules";
import { initialShipments, type NewShipmentInput } from "../shipments";
import type { Database } from "./index";
import {
  ConflictError,
  createShipment,
  deleteShipment,
  finishShipment,
  getShipment,
  getStats,
  isUniqueViolation,
  listShipmentEvents,
  listShipments,
  moveShipment,
  seedShipments,
  updateShipment,
} from "./shipments";
import { createTestDatabase } from "./test-database";

const input: NewShipmentInput = {
  reference: "REF-1",
  origin: "Monterrey, NL",
  destination: "Laredo, TX",
  driver: "Luis Mendoza",
  client: "Grupo Bimbo",
  vehicle: "T-18 · 53 ft",
  eta: "09:40",
  arrivalDate: "2026-12-10",
  stage: "En camino",
};

let database: Database;
let cleanup: () => Promise<void>;

beforeEach(async () => {
  ({ database, cleanup } = await createTestDatabase());
});

afterEach(async () => {
  await cleanup();
});

describe("generación de ids", () => {
  it("empieza en TR-0001 con la tabla vacía", async () => {
    expect((await createShipment(input, database)).id).toBe("TR-0001");
    expect((await createShipment(input, database)).id).toBe("TR-0002");
  });

  it("usa el número más alto existente + 1, no el último insertado", async () => {
    await seedShipments(initialShipments, database); // el mayor es TR-2856
    expect((await createShipment(input, database)).id).toBe("TR-2857");
  });

  it("no repite ids con inserciones concurrentes", async () => {
    await seedShipments(initialShipments, database);
    const created = await Promise.all(Array.from({ length: 25 }, () => createShipment(input, database)));
    const ids = created.map((shipment) => shipment.id).sort();
    expect(new Set(ids).size).toBe(25);
    expect(ids[0]).toBe("TR-2857");
    expect(ids.at(-1)).toBe("TR-2881");
  });

  it("reintenta si otra instancia ganó el mismo id (violación de unicidad)", async () => {
    let calls = 0;
    const racing: Database = {
      ...database,
      writeTransaction: (fn) => {
        calls += 1;
        if (calls === 1) return Promise.reject(Object.assign(new Error("duplicate key"), { code: "23505" }));
        return database.writeTransaction(fn);
      },
    };
    expect((await createShipment(input, racing)).id).toBe("TR-0001");
    expect(calls).toBe(2);
  });

  it("reconoce violaciones de unicidad de Postgres y SQLite, también envueltas", () => {
    expect(isUniqueViolation({ code: "23505" })).toBe(true);
    expect(isUniqueViolation(new Error("wrap", { cause: { code: "SQLITE_CONSTRAINT_PRIMARYKEY" } }))).toBe(true);
    expect(isUniqueViolation(new Error("UNIQUE constraint failed: shipments.id"))).toBe(true);
    expect(isUniqueViolation(new Error("otro error"))).toBe(false);
  });
});

describe("moveShipment", () => {
  it("regla 1: una etapa normal limpia la incidencia y registra el evento", async () => {
    const { id } = await createShipment(input, database);
    await moveShipment(id, { stage: "Retrasado", description: "Accidente en la autopista", correctedEta: "11:30" }, database);

    const { shipment, changed } = await moveShipment(id, { stage: "Llegada a cliente" }, database);
    expect(changed).toBe(true);
    expect(shipment).toMatchObject({ stage: "Llegada a cliente", eta: "11:30", incident: null });

    const events = await listShipmentEvents(id, database);
    expect(events?.map((event) => [event.fromStage, event.toStage])).toEqual([
      ["En camino", "Retrasado"],
      ["Retrasado", "Llegada a cliente"],
    ]);
  });

  it("regla 2: guarda la incidencia, corrige la ETA y audita ambas ETAs", async () => {
    const { id } = await createShipment(input, database);
    const { shipment } = await moveShipment(id, { stage: "Inhabilitado", description: "Falla mecánica", correctedEta: "15:10" }, database);

    expect(shipment).toMatchObject({
      stage: "Inhabilitado",
      eta: "15:10",
      incident: { stage: "Inhabilitado", description: "Falla mecánica", previousEta: "09:40" },
    });
    expect(await getShipment(id, database)).toEqual(shipment);

    const [event] = (await listShipmentEvents(id, database)) ?? [];
    expect(event).toMatchObject({
      shipmentId: id,
      fromStage: "En camino",
      toStage: "Inhabilitado",
      description: "Falla mecánica",
      previousEta: "09:40",
      newEta: "15:10",
    });
  });

  it("regla 2: sin descripción o sin ETA corregida, rechaza y no cambia nada", async () => {
    const { id } = await createShipment(input, database);
    await expect(moveShipment(id, { stage: "Retrasado", correctedEta: "11:00" }, database)).rejects.toBeInstanceOf(RuleViolation);
    await expect(moveShipment(id, { stage: "Retrasado", description: "Tráfico" }, database)).rejects.toBeInstanceOf(RuleViolation);

    expect(await getShipment(id, database)).toMatchObject({ stage: "En camino", eta: "09:40", incident: null });
    expect(await listShipmentEvents(id, database)).toEqual([]);
  });

  it("regla 3: mover a la misma etapa no escribe nada", async () => {
    const created = await createShipment(input, database);
    const { shipment, changed } = await moveShipment(created.id, { stage: "En camino" }, database);
    expect(changed).toBe(false);
    expect(shipment).toEqual(created);
    expect(await listShipmentEvents(created.id, database)).toEqual([]);
  });

  it("lanza NotFoundError para un viaje inexistente", async () => {
    await expect(moveShipment("TR-9999", { stage: "En puerto" }, database)).rejects.toMatchObject({ name: "NotFoundError" });
  });
});

describe("consultas", () => {
  beforeEach(async () => {
    await seedShipments(initialShipments, database);
  });

  it("lista en el orden del seed y busca sin distinguir mayúsculas", async () => {
    expect((await listShipments({}, database)).map((s) => s.id)).toEqual(initialShipments.map((s) => s.id));
    expect((await listShipments({ q: "mendoza" }, database)).map((s) => s.id)).toEqual(["TR-2841"]);
    expect((await listShipments({ q: "ref-9031" }, database)).map((s) => s.id)).toEqual(["TR-2841"]);
    expect((await listShipments({ q: "tr-27" }, database)).length).toBe(6);
    expect(await listShipments({ q: "100%" }, database)).toEqual([]);
  });

  it("filtra por alerta y por movimiento", async () => {
    expect((await listShipments({ filter: "Con alerta" }, database)).map((s) => s.id)).toEqual(["TR-2841", "TR-2772"]);
    expect((await listShipments({ filter: "En movimiento" }, database)).map((s) => s.id)).toEqual(["TR-2788", "TR-2772", "TR-2712"]);
  });

  it("calcula las estadísticas", async () => {
    expect(await getStats(database)).toMatchObject({ activeCount: 10, movingCount: 3, alertCount: 2 });
  });

  it("edita campos y elimina viajes junto con su historial", async () => {
    expect(await updateShipment("TR-2841", { driver: "Otro Conductor", alert: false }, database)).toMatchObject({
      driver: "Otro Conductor",
      alert: false,
      stage: "Sin salida",
    });
    await moveShipment("TR-2841", { stage: "En puerto" }, database);
    expect(await deleteShipment("TR-2841", database)).toBe(true);
    expect(await getShipment("TR-2841", database)).toBeNull();
    expect(await listShipmentEvents("TR-2841", database)).toBeNull();
    expect(await deleteShipment("TR-2841", database)).toBe(false);
  });
});

describe("tipo de carga y última ubicación", () => {
  it("por omisión crea carga suelta, sin contenedores ni ubicación", async () => {
    expect(await createShipment(input, database)).toMatchObject({ cargoType: "Carga suelta", containers: null, lastLocation: null });
  });

  it("contenedores exige el texto de contenedores", async () => {
    await expect(createShipment({ ...input, cargoType: "Contenedores", containers: "  " }, database)).rejects.toBeInstanceOf(RuleViolation);
    expect(await createShipment({ ...input, cargoType: "Contenedores", containers: " MSCU 1 " }, database)).toMatchObject({
      cargoType: "Contenedores",
      containers: "MSCU 1",
    });
  });

  it("carga suelta descarta los contenedores", async () => {
    expect(await createShipment({ ...input, cargoType: "Carga suelta", containers: "MSCU 1" }, database)).toMatchObject({ containers: null });
  });

  it("al editar valida el tipo de carga con lo que ya está guardado", async () => {
    const { id } = await createShipment(input, database);
    await expect(updateShipment(id, { cargoType: "Contenedores" }, database)).rejects.toBeInstanceOf(RuleViolation);
    expect(await updateShipment(id, { cargoType: "Contenedores", containers: "TGHU 2" }, database)).toMatchObject({ containers: "TGHU 2" });
    expect(await updateShipment(id, { containers: "TGHU 3" }, database)).toMatchObject({ cargoType: "Contenedores", containers: "TGHU 3" });
    await expect(updateShipment(id, { containers: null }, database)).rejects.toBeInstanceOf(RuleViolation);
    expect(await updateShipment(id, { cargoType: "Carga suelta" }, database)).toMatchObject({ cargoType: "Carga suelta", containers: null });
  });

  it("guarda y borra la última ubicación", async () => {
    const { id } = await createShipment(input, database);
    expect(await updateShipment(id, { lastLocation: "Km 85" }, database)).toMatchObject({ lastLocation: "Km 85" });
    expect(await updateShipment(id, { lastLocation: null }, database)).toMatchObject({ lastLocation: null });
  });
});

describe("cliente", () => {
  it("se guarda, se edita y se puede buscar", async () => {
    const { id } = await createShipment({ ...input, client: "Cliente Unico" }, database);
    expect(await getShipment(id, database)).toMatchObject({ client: "Cliente Unico" });
    expect((await listShipments({ q: "unico" }, database)).map((s) => s.id)).toEqual([id]);
    expect(await updateShipment(id, { client: "Lala" }, database)).toMatchObject({ client: "Lala" });
  });
});

describe("finalizar viajes", () => {
  beforeEach(async () => {
    await seedShipments(initialShipments, database);
  });

  it("saca el viaje del tablero y de las estadísticas, y lo pasa al historial", async () => {
    const finished = await finishShipment("TR-2772", database);
    expect(finished.finishedAt).not.toBeNull();
    expect(finished.stage).toBe("En camino");

    expect((await listShipments({}, database)).map((s) => s.id)).not.toContain("TR-2772");
    expect((await listShipments({ status: "finalizados" }, database)).map((s) => s.id)).toEqual(["TR-2772"]);
    expect(await listShipments({ status: "todos" }, database)).toHaveLength(initialShipments.length);
    expect(await getStats(database)).toMatchObject({ activeCount: 9, movingCount: 2, alertCount: 1 });
  });

  it("ordena el historial del último finalizado al primero", async () => {
    await finishShipment("TR-2689", database);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await finishShipment("TR-2841", database);
    expect((await listShipments({ status: "finalizados" }, database)).map((s) => s.id)).toEqual(["TR-2841", "TR-2689"]);
  });

  it("finalizar dos veces no cambia nada y un viaje finalizado ya no se mueve ni se edita", async () => {
    const first = await finishShipment("TR-2841", database);
    expect(await finishShipment("TR-2841", database)).toEqual(first);
    await expect(moveShipment("TR-2841", { stage: "En puerto" }, database)).rejects.toBeInstanceOf(ConflictError);
    await expect(updateShipment("TR-2841", { lastLocation: "x" }, database)).rejects.toBeInstanceOf(ConflictError);
    await expect(finishShipment("TR-0000", database)).rejects.toThrow("No existe");
  });
});

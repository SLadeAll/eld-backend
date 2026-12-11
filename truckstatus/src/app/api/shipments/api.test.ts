import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createTestDatabase } from "@/lib/db/test-database";
import { seedShipments } from "@/lib/db/shipments";
import { addDaysToKey, initialShipments, startOfOperationDay, todayInOperation } from "@/lib/shipments";
import { POST as move } from "./[id]/move/route";
import { GET as getEvents } from "./[id]/events/route";
import { PATCH as patch } from "./[id]/route";
import { POST as finish } from "./[id]/finish/route";
import { GET as list, POST as create } from "./route";
import { GET as history } from "./history/route";
import { GET as exportHistory } from "./history/export/route";

let cleanup: () => Promise<void>;

beforeAll(async () => {
  const test = await createTestDatabase();
  cleanup = test.cleanup;
  await seedShipments(initialShipments, test.database);
  // Los handlers usan la conexión compartida, que lee DATABASE_URL la primera vez.
  process.env.DATABASE_URL = test.url;
});

afterAll(async () => {
  const { getDatabase } = await import("@/lib/db");
  await getDatabase().close();
  await cleanup();
});

const json = (url: string, method: string, body: unknown) =>
  new NextRequest(`http://localhost${url}`, { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

describe("API", () => {
  it("POST /api/shipments crea con 201 y el siguiente id", async () => {
    const response = await create(
      json("/api/shipments", "POST", {
        reference: "REF-1",
        origin: "Monterrey, NL",
        destination: "Laredo, TX",
        driver: "Luis Mendoza",
        client: "Grupo Bimbo",
        vehicle: "T-18 · 53 ft",
        eta: "09:40",
        arrivalDate: "2026-12-10",
        stage: "Sin salida",
      }),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ id: "TR-2857", alert: false, incident: null });
  });

  it("POST /api/shipments responde 400 con details de Zod", async () => {
    const response = await create(json("/api/shipments", "POST", { reference: "" }));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toEqual(expect.any(String));
    expect(body.details.length).toBeGreaterThan(0);
  });

  it("responde 400 si el cuerpo no es JSON", async () => {
    const request = new NextRequest("http://localhost/api/shipments", { method: "POST", body: "{nope" });
    expect((await create(request)).status).toBe(400);
  });

  it("POST /move a una incidencia sin descripción responde 400", async () => {
    const response = await move(json("/api/shipments/TR-2788/move", "POST", { stage: "Retrasado", correctedEta: "11:00" }), ctx("TR-2788"));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: expect.stringContaining("descripción") });
  });

  it("POST /move a una incidencia completa responde 200 y queda en el historial", async () => {
    const response = await move(
      json("/api/shipments/TR-2788/move", "POST", { stage: "Retrasado", description: "Bloqueo carretero", correctedEta: "11:00" }),
      ctx("TR-2788"),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ stage: "Retrasado", eta: "11:00", incident: { previousEta: "08:55" } });

    const events = await (await getEvents(new NextRequest("http://localhost/api/shipments/TR-2788/events"), ctx("TR-2788"))).json();
    expect(events).toHaveLength(1);
  });

  it("POST /move a un viaje inexistente responde 404", async () => {
    const response = await move(json("/api/shipments/TR-0000/move", "POST", { stage: "En puerto" }), ctx("TR-0000"));
    expect(response.status).toBe(404);
  });

  it("PATCH rechaza cambiar la etapa", async () => {
    const response = await patch(json("/api/shipments/TR-2841", "PATCH", { stage: "En puerto" }), ctx("TR-2841"));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("/move");
  });

  it("PATCH edita tipo de carga y última ubicación; vacío se guarda como null", async () => {
    let response = await patch(json("/api/shipments/TR-2788", "PATCH", { lastLocation: "Km 120" }), ctx("TR-2788"));
    expect(await response.json()).toMatchObject({ lastLocation: "Km 120", cargoType: "Carga suelta" });

    response = await patch(json("/api/shipments/TR-2788", "PATCH", { cargoType: "Contenedores" }), ctx("TR-2788"));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("contenedores");

    response = await patch(json("/api/shipments/TR-2788", "PATCH", { cargoType: "Contenedores", containers: "MSCU 1", lastLocation: "" }), ctx("TR-2788"));
    expect(await response.json()).toMatchObject({ cargoType: "Contenedores", containers: "MSCU 1", lastLocation: null });

    response = await patch(json("/api/shipments/TR-2788", "PATCH", { cargoType: "Granel" }), ctx("TR-2788"));
    expect(response.status).toBe(400);
  });

  it("el cliente es obligatorio al crear y no se puede vaciar al editar", async () => {
    const body = { reference: "REF-2", origin: "A", destination: "B", driver: "C D", vehicle: "T-1", eta: "10:00", arrivalDate: "2026-12-10", stage: "Sin salida" };
    let response = await create(json("/api/shipments", "POST", body));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("cliente");

    response = await create(json("/api/shipments", "POST", { ...body, client: "   " }));
    expect(response.status).toBe(400);

    for (const client of ["", null]) {
      response = await patch(json("/api/shipments/TR-2841", "PATCH", { client }), ctx("TR-2841"));
      expect(response.status).toBe(400);
    }
  });

  it("POST /:id/finish pasa el viaje al historial; luego /move responde 409", async () => {
    const post = (url: string) => new NextRequest(`http://localhost${url}`, { method: "POST" });
    const response = await finish(post("/api/shipments/TR-2689/finish"), ctx("TR-2689"));
    expect(response.status).toBe(200);
    expect((await response.json()).finishedAt).toEqual(expect.any(String));

    const open = await (await list(new NextRequest("http://localhost/api/shipments"))).json();
    expect(open.map((s: { id: string }) => s.id)).not.toContain("TR-2689");
    const past = await (await list(new NextRequest("http://localhost/api/shipments?status=finalizados"))).json();
    expect(past.map((s: { id: string }) => s.id)).toEqual(["TR-2689"]);
    expect((await list(new NextRequest("http://localhost/api/shipments?status=otro"))).status).toBe(400);

    const moved = await move(json("/api/shipments/TR-2689/move", "POST", { stage: "En puerto" }), ctx("TR-2689"));
    expect(moved.status).toBe(409);
    expect((await finish(post("/api/shipments/TR-0000/finish"), ctx("TR-0000"))).status).toBe(404);
  });

  it("la fecha de llegada es obligatoria, debe existir y no se puede vaciar", async () => {
    const body = { reference: "REF-3", client: "X", origin: "A", destination: "B", driver: "C D", vehicle: "T-1", eta: "10:00", stage: "Sin salida" };
    for (const arrivalDate of [undefined, "", "2026-02-30", "10/12/2026"]) {
      const response = await create(json("/api/shipments", "POST", { ...body, arrivalDate }));
      expect(response.status).toBe(400);
    }
    const created = await create(json("/api/shipments", "POST", { ...body, arrivalDate: "2026-12-31" }));
    expect(await created.json()).toMatchObject({ arrivalDate: "2026-12-31" });

    expect((await patch(json("/api/shipments/TR-2841", "PATCH", { arrivalDate: null }), ctx("TR-2841"))).status).toBe(400);
    const changed = await patch(json("/api/shipments/TR-2841", "PATCH", { arrivalDate: "2027-01-02" }), ctx("TR-2841"));
    expect(await changed.json()).toMatchObject({ arrivalDate: "2027-01-02" });
  });

  it("GET /api/shipments filtra con q y filter, y valida el filtro", async () => {
    const response = await list(new NextRequest("http://localhost/api/shipments?q=laredo&filter=Con%20alerta"));
    expect((await response.json()).map((s: { id: string }) => s.id)).toEqual(["TR-2841"]);

    expect((await list(new NextRequest("http://localhost/api/shipments?filter=Otro"))).status).toBe(400);
  });

  it("GET /history pagina los finalizados del rango y da el total", async () => {
    const post = (url: string) => new NextRequest(`http://localhost${url}`, { method: "POST" });
    // TR-2689 ya se finalizó en la prueba anterior; se finalizan 11 más en total con éstos.
    for (const id of ["TR-2856", "TR-2819", "TR-2804", "TR-2788", "TR-2772", "TR-2761", "TR-2743", "TR-2730", "TR-2712", "TR-2689", "TR-2841"]) {
      expect((await finish(post(`/api/shipments/${id}/finish`), ctx(id))).status).toBe(200);
    }
    const today = todayInOperation();
    const get = (params: string) => history(new NextRequest(`http://localhost/api/shipments/history?${params}`));

    const first = await (await get(`from=${today}&to=${today}`)).json();
    expect(first).toMatchObject({ total: 11, page: 1, pageSize: 10, totalPages: 2 });
    expect(first.items).toHaveLength(10);
    expect(first.items[0].id).toBe("TR-2841"); // el último finalizado va primero

    const second = await (await get(`from=${today}&to=${today}&page=2`)).json();
    expect(second.items.map((s: { id: string }) => s.id)).toEqual(["TR-2689"]);

    const searched = await (await get(`from=${today}&to=${today}&q=laredo`)).json();
    expect(searched).toMatchObject({ total: 1, totalPages: 1 });

    const yesterday = addDaysToKey(today, -1);
    expect(await (await get(`from=${yesterday}&to=${yesterday}`)).json()).toMatchObject({ items: [], total: 0, totalPages: 0 });

    for (const bad of ["", `from=${today}`, `from=${today}&to=${yesterday}`, `from=${today}&to=${today}&page=0`, `from=${today}&to=${today}&pageSize=51`]) {
      expect((await get(bad)).status).toBe(400);
    }
  });

  it("los días del historial empiezan a medianoche de Ciudad de México (UTC-6)", () => {
    expect(startOfOperationDay("2026-12-11").toISOString()).toBe("2026-12-11T06:00:00.000Z");
    expect(addDaysToKey("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("GET /history/export da un CSV con todos los finalizados del rango", async () => {
    const today = todayInOperation();
    const response = await exportHistory(new NextRequest(`http://localhost/api/shipments/history/export?from=${today}&to=${today}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/csv");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM: Excel abre los acentos bien
    const lines = new TextDecoder().decode(bytes).trimEnd().split("\r\n");
    expect(lines[0]).toMatch(/^Viaje,Cliente,Referencia/);
    expect(lines).toHaveLength(12); // encabezado + los 11 finalizados, sin paginar
    expect(lines[1].startsWith("TR-2689,")).toBe(true); // del primero finalizado al último

    const bad = await exportHistory(new NextRequest("http://localhost/api/shipments/history/export?from=" + today));
    expect(bad.status).toBe(400);
  });
});

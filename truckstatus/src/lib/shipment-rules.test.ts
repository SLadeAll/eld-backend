import { describe, expect, it } from "vitest";
import { planMove, RuleViolation } from "./shipment-rules";
import { formatShipmentId, nextShipmentId } from "./shipments";
import { moveShipmentSchema, newShipmentSchema } from "./validation";

describe("planMove", () => {
  const current = { stage: "En camino" as const, eta: "10:30" };

  it("regla 3: mover a la misma etapa no hace nada", () => {
    expect(planMove(current, { stage: "En camino" })).toEqual({ kind: "noop" });
    // Ni siquiera exige descripción si ya está en una etapa de incidencia.
    expect(planMove({ stage: "Retrasado", eta: "11:00" }, { stage: "Retrasado" })).toEqual({ kind: "noop" });
  });

  it("regla 1: una etapa normal limpia la incidencia y conserva la ETA", () => {
    const plan = planMove({ stage: "Retrasado", eta: "12:15" }, { stage: "Llegada a cliente", description: "ignorada", correctedEta: "23:00" });
    expect(plan).toEqual({
      kind: "move",
      next: { stage: "Llegada a cliente", eta: "12:15", incident: null },
      event: { fromStage: "Retrasado", toStage: "Llegada a cliente", description: null, previousEta: "12:15", newEta: "12:15" },
    });
  });

  it.each(["Retrasado", "Inhabilitado"] as const)("regla 2: %s guarda la incidencia y corrige la ETA", (stage) => {
    const plan = planMove(current, { stage, description: "  Tráfico detenido  ", correctedEta: "13:45" });
    expect(plan).toEqual({
      kind: "move",
      next: { stage, eta: "13:45", incident: { stage, description: "Tráfico detenido", previousEta: "10:30" } },
      event: { fromStage: "En camino", toStage: stage, description: "Tráfico detenido", previousEta: "10:30", newEta: "13:45" },
    });
  });

  it("regla 2: de una incidencia a otra, previousEta es la ETA ya corregida", () => {
    const plan = planMove({ stage: "Retrasado", eta: "13:45" }, { stage: "Inhabilitado", description: "Falla mecánica", correctedEta: "18:00" });
    expect(plan.kind === "move" && plan.next.incident?.previousEta).toBe("13:45");
  });

  it.each([
    [{ correctedEta: "13:45" }, "description"],
    [{ description: "   ", correctedEta: "13:45" }, "description"],
    [{ description: "Tráfico" }, "correctedEta"],
    [{ description: "Tráfico", correctedEta: "" }, "correctedEta"],
    [{ description: "Tráfico", correctedEta: "25:00" }, "correctedEta"],
    [{ description: "Tráfico", correctedEta: "9:5" }, "correctedEta"],
  ])("regla 2: rechaza %o (falta %s)", (extra, field) => {
    const attempt = () => planMove(current, { stage: "Retrasado", ...extra });
    expect(attempt).toThrow(RuleViolation);
    try {
      attempt();
    } catch (error) {
      expect((error as RuleViolation).field).toBe(field);
    }
  });
});

describe("generación de ids", () => {
  it("formatea con prefijo TR- y al menos 4 dígitos", () => {
    expect(formatShipmentId(7)).toBe("TR-0007");
    expect(formatShipmentId(2857)).toBe("TR-2857");
    expect(formatShipmentId(12345)).toBe("TR-12345");
  });

  it("usa el número más alto + 1", () => {
    expect(nextShipmentId(2856)).toBe("TR-2857");
    expect(nextShipmentId(9999)).toBe("TR-10000");
    expect(nextShipmentId(null)).toBe("TR-0001");
  });
});

describe("validación", () => {
  const valid = {
    reference: "REF-1",
    origin: "Monterrey, NL",
    destination: "Laredo, TX",
    driver: "Luis Mendoza",
    client: "Grupo Bimbo",
    vehicle: "T-18 · 53 ft",
    eta: "09:40",
    arrivalDate: "2026-12-10",
    stage: "Sin salida",
  };

  it("acepta un viaje nuevo válido y pone alert=false por defecto", () => {
    expect(newShipmentSchema.parse(valid)).toEqual({ ...valid, alert: false, cargoType: "Carga suelta" });
  });

  it("rechaza campos vacíos, ETA inválida, campos extra y etapas de incidencia", () => {
    expect(newShipmentSchema.safeParse({ ...valid, driver: "  " }).success).toBe(false);
    expect(newShipmentSchema.safeParse({ ...valid, eta: "9:40" }).success).toBe(false);
    expect(newShipmentSchema.safeParse({ ...valid, id: "TR-1" }).success).toBe(false);
    expect(newShipmentSchema.safeParse({ ...valid, stage: "Retrasado" }).success).toBe(false);
  });

  it("el cuerpo de /move valida la etapa y el formato de la ETA corregida", () => {
    expect(moveShipmentSchema.safeParse({ stage: "Otra" }).success).toBe(false);
    expect(moveShipmentSchema.safeParse({ stage: "Retrasado", correctedEta: "7pm" }).success).toBe(false);
    expect(moveShipmentSchema.safeParse({ stage: "Retrasado", description: "x", correctedEta: "19:00" }).success).toBe(true);
  });
});

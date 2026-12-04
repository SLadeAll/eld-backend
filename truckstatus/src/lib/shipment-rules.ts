import { ETA_PATTERN, isIncidentStage, type CargoType, type Incident, type MoveShipmentInput, type Shipment, type Stage } from "./shipments";

/**
 * Reglas de cambio de etapa. Es código puro: el servidor lo usa como fuente de
 * verdad y el cliente lo reutiliza para la actualización optimista, así ambos
 * calculan exactamente el mismo resultado.
 */

/** Se viola una regla de negocio: la API responde 400. */
export class RuleViolation extends Error {
  constructor(
    message: string,
    readonly field?: keyof MoveShipmentInput | "containers",
  ) {
    super(message);
    this.name = "RuleViolation";
  }
}

export type MoveEvent = {
  fromStage: Stage;
  toStage: Stage;
  description: string | null;
  previousEta: string;
  newEta: string;
};

export type MovePlan =
  | { kind: "noop" }
  | {
      kind: "move";
      next: { stage: Stage; eta: string; incident: Incident | null };
      event: MoveEvent;
    };

export function planMove(current: Pick<Shipment, "stage" | "eta">, input: MoveShipmentInput): MovePlan {
  const { stage } = input;

  // Regla 3: mover a la etapa actual no hace nada.
  if (stage === current.stage) return { kind: "noop" };

  // Regla 2: las etapas de incidencia exigen descripción y ETA corregida.
  if (isIncidentStage(stage)) {
    const description = input.description?.trim() ?? "";
    const correctedEta = input.correctedEta?.trim() ?? "";

    if (!description) {
      throw new RuleViolation(`Para mover el viaje a “${stage}” se requiere una descripción del evento.`, "description");
    }
    if (!ETA_PATTERN.test(correctedEta)) {
      throw new RuleViolation(`Para mover el viaje a “${stage}” se requiere una ETA corregida en formato HH:MM.`, "correctedEta");
    }

    return {
      kind: "move",
      next: { stage, eta: correctedEta, incident: { stage, description, previousEta: current.eta } },
      event: { fromStage: current.stage, toStage: stage, description, previousEta: current.eta, newEta: correctedEta },
    };
  }

  // Regla 1: una etapa normal limpia la incidencia (la ETA se conserva).
  return {
    kind: "move",
    next: { stage, eta: current.eta, incident: null },
    event: { fromStage: current.stage, toStage: stage, description: null, previousEta: current.eta, newEta: current.eta },
  };
}

/**
 * Regla del tipo de carga: "Contenedores" exige el texto de contenedores;
 * "Carga suelta" no guarda contenedores.
 */
export function resolveCargo(cargoType: CargoType, containers: string | null | undefined) {
  if (cargoType === "Carga suelta") return { cargoType, containers: null };
  const value = containers?.trim() ?? "";
  if (!value) throw new RuleViolation("Para carga en “Contenedores” indica los contenedores.", "containers");
  return { cargoType, containers: value };
}

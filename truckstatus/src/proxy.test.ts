import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

const request = (method: string, origin?: string) =>
  new NextRequest("http://localhost:3000/api/shipments", { method, headers: origin ? { origin } : {} });

afterEach(() => {
  delete process.env.CORS_ORIGINS;
});

describe("CORS", () => {
  it("responde el preflight de un origen permitido con 204", () => {
    const response = proxy(request("OPTIONS", "http://localhost:5173"));
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(response.headers.get("access-control-allow-methods")).toContain("PATCH");
  });

  it("no permite orígenes fuera de CORS_ORIGINS", () => {
    process.env.CORS_ORIGINS = "https://app.example.com, http://localhost:4173/";
    expect(proxy(request("GET", "http://localhost:5173")).headers.get("access-control-allow-origin")).toBeNull();
    expect(proxy(request("GET", "http://localhost:4173")).headers.get("access-control-allow-origin")).toBe("http://localhost:4173");
    expect(proxy(request("POST", "https://app.example.com")).headers.get("access-control-allow-origin")).toBe("https://app.example.com");
  });

  it("las solicitudes sin Origin (mismo origen, curl) pasan sin cabecera de CORS", () => {
    const response = proxy(request("GET"));
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});

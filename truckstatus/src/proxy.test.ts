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

  const allowed = (origin: string) => proxy(request("GET", origin)).headers.get("access-control-allow-origin");

  it("permite el front en producción y sus previews de Vercel", () => {
    expect(allowed("https://assessment-front-end-neon.vercel.app")).toBe("https://assessment-front-end-neon.vercel.app");
    const preview = "https://assessment-front-end-git-feat-truckstatus-sladealls-projects.vercel.app";
    expect(allowed(preview)).toBe(preview);
  });

  it("rechaza otros orígenes, incluidos dominios que sólo imitan al front", () => {
    expect(allowed("https://evil.example")).toBeNull();
    expect(allowed("https://assessment-front-end.vercel.app.evil.example")).toBeNull();
    expect(allowed("http://assessment-front-end-neon.vercel.app")).toBeNull();
  });

  it("CORS_ORIGINS agrega orígenes sin quitar los predeterminados", () => {
    process.env.CORS_ORIGINS = "https://app.example.com, http://localhost:4173/";
    expect(allowed("http://localhost:4173")).toBe("http://localhost:4173");
    expect(proxy(request("POST", "https://app.example.com")).headers.get("access-control-allow-origin")).toBe("https://app.example.com");
    expect(allowed("http://localhost:5173")).toBe("http://localhost:5173");
  });

  it("las solicitudes sin Origin (mismo origen, curl) pasan sin cabecera de CORS", () => {
    const response = proxy(request("GET"));
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});

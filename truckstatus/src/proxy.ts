import { NextResponse, type NextRequest } from "next/server";

/**
 * CORS para el frontend (assessment-front-end), que vive en otro origen.
 * Mismo criterio que CORS_ALLOWED_ORIGINS del backend Django (assesBackend):
 * orígenes fijos + previews de Vercel del front + CORS_ORIGINS (extra, separados por comas).
 */
const DEFAULT_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "https://assessment-front-end-neon.vercel.app",
];

/** Deployments de preview del front en Vercel. */
const ORIGIN_PATTERNS = [/^https:\/\/assessment-front-end[a-z0-9-]*\.vercel\.app$/];

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "600",
  Vary: "Origin",
};

function isAllowedOrigin(origin: string) {
  const extra = (process.env.CORS_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return [...DEFAULT_ORIGINS, ...extra].includes(origin) || ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
}

export function proxy(request: NextRequest) {
  const origin = request.headers.get("origin") ?? "";
  const headers: Record<string, string> = { ...corsHeaders };
  if (origin && isAllowedOrigin(origin)) headers["Access-Control-Allow-Origin"] = origin;

  // Preflight: responde aquí mismo, sin llegar a los route handlers.
  if (request.method === "OPTIONS") {
    return new NextResponse(null, { status: 204, headers });
  }

  const response = NextResponse.next();
  for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
  return response;
}

export const config = {
  matcher: "/api/:path*",
};

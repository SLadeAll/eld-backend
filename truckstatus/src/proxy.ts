import { NextResponse, type NextRequest } from "next/server";

/**
 * CORS para el frontend, que vive en otro origen (p. ej. Vite en
 * http://localhost:5173). Orígenes permitidos: CORS_ORIGINS, separados por comas.
 */
const DEFAULT_ORIGINS = "http://localhost:5173";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "600",
  Vary: "Origin",
};

function allowedOrigins() {
  return (process.env.CORS_ORIGINS ?? DEFAULT_ORIGINS)
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

export function proxy(request: NextRequest) {
  const origin = request.headers.get("origin") ?? "";
  const headers: Record<string, string> = { ...corsHeaders };
  if (origin && allowedOrigins().includes(origin)) headers["Access-Control-Allow-Origin"] = origin;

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

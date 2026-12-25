import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const WORKSPACE_PAGES = ["/projects", "/board", "/backlog", "/issues", "/reports"];
const WORKSPACE_APIS = [
  "/api/projects",
  "/api/issues",
  "/api/sprints",
  "/api/board",
  "/api/reports",
  "/api/users",
  "/api/search",
];

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET && process.env.NODE_ENV === "production") {
  throw new Error("JWT_SECRET must be set in production");
}

const key = new TextEncoder().encode(
  JWT_SECRET || "dev_only_insecure_secret_set_JWT_SECRET_in_env"
);
const SESSION_COOKIE_NAME = "task_tracker_session";

interface TokenPayload {
  userId: string;
  name: string;
  email: string;
  role: "ADMIN" | "EMPLOYEE";
  isActive: boolean;
}

async function verifyToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
    });
    return payload as unknown as TokenPayload;
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Static assets & internal routes
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    pathname.startsWith("/api/auth/login") ||
    pathname.startsWith("/api/auth/logout") ||
    pathname.startsWith("/api/public")
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = token ? await verifyToken(token) : null;

  // Root path redirect
  if (pathname === "/") {
    if (user) {
      if (user.role === "ADMIN") {
        return NextResponse.redirect(new URL("/admin/dashboard", request.url));
      }
      return NextResponse.redirect(new URL("/employee/dashboard", request.url));
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // Login page access
  if (pathname === "/login") {
    if (user) {
      if (user.role === "ADMIN") {
        return NextResponse.redirect(new URL("/admin/dashboard", request.url));
      }
      return NextResponse.redirect(new URL("/employee/dashboard", request.url));
    }
    return NextResponse.next();
  }

  // Admin routes protection (UI)
  if (pathname.startsWith("/admin")) {
    if (!user) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("from", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (user.role !== "ADMIN") {
      // Employees must NOT access admin pages
      return NextResponse.redirect(new URL("/employee/dashboard", request.url));
    }
    return NextResponse.next();
  }

  // Employee routes protection (UI)
  if (pathname.startsWith("/employee")) {
    if (!user) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("from", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (!user.isActive) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("error", "account_deactivated");
      const response = NextResponse.redirect(loginUrl);
      response.cookies.delete(SESSION_COOKIE_NAME);
      return response;
    }
    return NextResponse.next();
  }

  // Workspace pages (Jira-style surface shared by admins and employees)
  if (WORKSPACE_PAGES.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    if (!user) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("from", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (!user.isActive) {
      const response = NextResponse.redirect(new URL("/login?error=account_deactivated", request.url));
      response.cookies.delete(SESSION_COOKIE_NAME);
      return response;
    }
    return NextResponse.next();
  }

  // Workspace APIs: any authenticated, active user (project roles are checked per route)
  if (WORKSPACE_APIS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    if (!user) {
      return NextResponse.json({ error: "Unauthorized: Please log in" }, { status: 401 });
    }
    if (!user.isActive) {
      return NextResponse.json({ error: "Account deactivated" }, { status: 403 });
    }
    return NextResponse.next();
  }

  // Admin API protection
  if (pathname.startsWith("/api/admin")) {
    if (!user || user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden: Admin access required" }, { status: 403 });
    }
    return NextResponse.next();
  }

  // Employee API protection
  if (pathname.startsWith("/api/employee")) {
    if (!user) {
      return NextResponse.json({ error: "Unauthorized: Please log in" }, { status: 401 });
    }
    if (!user.isActive) {
      return NextResponse.json({ error: "Account deactivated" }, { status: 403 });
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/admin/:path*",
    "/employee/:path*",
    "/api/admin/:path*",
    "/api/employee/:path*",
    "/projects/:path*",
    "/board/:path*",
    "/backlog/:path*",
    "/issues/:path*",
    "/reports/:path*",
    "/api/projects/:path*",
    "/api/issues/:path*",
    "/api/sprints/:path*",
    "/api/board/:path*",
    "/api/reports/:path*",
    "/api/users/:path*",
    "/api/search/:path*",
  ],
};


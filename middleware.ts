import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

type UserRole = "admin" | "commercial" | "comptable";

const routePermissions: Record<string, UserRole[]> = {
  "/": ["admin", "commercial", "comptable"],

  "/clients": ["admin", "commercial"],
  "/prospects": ["admin", "commercial"],
  "/ventes": ["admin", "commercial"],
  "/activites": ["admin", "commercial"],

  "/revenus": ["admin", "commercial", "comptable"],
  "/factures": ["admin", "commercial", "comptable"],
  "/paiements": ["admin", "commercial", "comptable"],

  "/creances": ["admin", "comptable"],
  "/depenses": ["admin", "comptable"],

  "/rapports": ["admin", "commercial"],
  "/rapports-financiers": ["admin", "comptable"],
  "/documents-comptables": ["admin", "comptable"],

  "/equipe": ["admin"],
  "/parametres": ["admin", "commercial"],
};

function matchesRoute(pathname: string, route: string) {
  if (route === "/") {
    return pathname === "/";
  }

  return (
    pathname === route ||
    pathname.startsWith(`${route}/`)
  );
}

function copyCookies(
  source: NextResponse,
  destination: NextResponse
) {
  source.cookies.getAll().forEach((cookie) => {
    destination.cookies.set(cookie);
  });

  return destination;
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },

        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          response = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  const isLoginPage =
    pathname === "/login" ||
    pathname === "/register";

  const matchingRoute = Object.keys(routePermissions).find(
    (route) => matchesRoute(pathname, route)
  );

  const isProtectedRoute = Boolean(matchingRoute);

  // Vérifier l'authentification
  if (isProtectedRoute && (!user || authError)) {
    const redirectUrl = request.nextUrl.clone();

    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set("next", pathname);

    return copyCookies(
      response,
      NextResponse.redirect(redirectUrl)
    );
  }

  // Les visiteurs peuvent accéder aux pages publiques
  if (!user || authError) {
    return response;
  }

  // Récupérer le rôle de l'utilisateur
  const { data: membership, error: membershipError } =
    await supabase
      .from("organization_members")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();

  // Bloquer si le rôle ne peut pas être vérifié
  if (membershipError) {
    console.error(
      "Erreur récupération du rôle :",
      membershipError
    );

    return new NextResponse(
      "Impossible de vérifier vos autorisations.",
      { status: 503 }
    );
  }

  const role = membership?.role as UserRole | undefined;

  const validRoles: UserRole[] = [
    "admin",
    "commercial",
    "comptable",
  ];

  const hasValidRole =
    Boolean(role && validRoles.includes(role));

  // Redirection après connexion
  if (isLoginPage && hasValidRole) {
    return copyCookies(
      response,
      NextResponse.redirect(new URL("/", request.url))
    );
  }

  // Refuser les routes protégées sans rôle valide
  if (isProtectedRoute && !hasValidRole) {
    return new NextResponse(
      "Accès refusé : aucun rôle valide n'est associé à votre compte.",
      { status: 403 }
    );
  }

  // Vérifier les permissions de la route
  if (matchingRoute && role) {
    const allowedRoles = routePermissions[matchingRoute];

    if (!allowedRoles.includes(role)) {
      return copyCookies(
        response,
        NextResponse.redirect(new URL("/", request.url))
      );
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
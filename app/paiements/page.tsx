"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "../../lib/supabase-browser";

type UserRole = "admin" | "commercial" | "comptable";

type NavigationItem = {
  label: string;
  href: string;
  icon: string;
  roles: UserRole[];
  enabled?: boolean;
};

type NavigationGroup = {
  title: string;
  items: NavigationItem[];
};

const ALL_ROLES: UserRole[] = ["admin", "commercial", "comptable"];
const ADMIN_ROLES: UserRole[] = ["admin"];
const COMMERCIAL_ROLES: UserRole[] = ["admin", "commercial"];
const FINANCIAL_ROLES: UserRole[] = ALL_ROLES;

const navigation: NavigationGroup[] = [
  {
    title: "ESPACE DE TRAVAIL",
    items: [
      {
        label: "Vue d'ensemble",
        href: "/",
        icon: "▦",
        roles: ALL_ROLES,
      },
      {
        label: "Clients",
        href: "/clients",
        icon: "♙",
        roles: COMMERCIAL_ROLES,
      },
      {
        label: "Prospects",
        href: "/prospects",
        icon: "◎",
        roles: COMMERCIAL_ROLES,
      },
      {
        label: "Ventes",
        href: "/ventes",
        icon: "↗",
        roles: COMMERCIAL_ROLES,
      },
      {
        label: "Revenus",
        href: "/revenus",
        icon: "↗♙",
        roles: FINANCIAL_ROLES,
      },
      {
        label: "Factures",
        href: "/factures",
        icon: "▤",
        roles: FINANCIAL_ROLES,
      },
      {
        label: "Paiements",
        href: "/paiements",
        icon: "◈",
        roles: FINANCIAL_ROLES,
      },
      {
        label: "Activités",
        href: "/activites",
        icon: "◷",
        roles: COMMERCIAL_ROLES,
      },
    ],
  },
  {
    title: "FINANCE",
    items: [
      {
        label: "Créances",
        href: "/creances",
        icon: "◷",
        roles: FINANCIAL_ROLES,
        enabled: false,
      },
      {
        label: "Dépenses",
        href: "/depenses",
        icon: "↘",
        roles: FINANCIAL_ROLES,
        enabled: false,
      },
      {
        label: "Rapports financiers",
        href: "/rapports-financiers",
        icon: "▥",
        roles: FINANCIAL_ROLES,
        enabled: false,
      },
      {
        label: "Documents comptables",
        href: "/documents-comptables",
        icon: "▧",
        roles: FINANCIAL_ROLES,
        enabled: false,
      },
    ],
  },
  {
    title: "ANALYSE",
    items: [
      {
        label: "Rapports",
        href: "/rapports",
        icon: "▥",
        roles: COMMERCIAL_ROLES,
      },
      {
        label: "Équipe",
        href: "/equipe",
        icon: "♧",
        roles: ADMIN_ROLES,
      },
    ],
  },
];

const roleLabels: Record<UserRole, string> = {
  admin: "Administrateur",
  commercial: "Commercial",
  comptable: "Comptable",
};

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();

  const [supabase] = useState(() => createSupabaseBrowserClient());

  const [userName, setUserName] = useState("Chargement...");
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [userRoleLabel, setUserRoleLabel] = useState("Chargement...");
  const [organizationName, setOrganizationName] =
    useState("Chargement...");
  const [initials, setInitials] = useState("U");
  const [signingOut, setSigningOut] = useState(false);

  const [loading, setLoading] = useState(true);

  const filteredNavigation = useMemo(() => {
    if (!userRole) return [];

    return navigation
      .map((group) => ({
        ...group,
        items: group.items.filter((item) =>
          item.roles.includes(userRole)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [userRole]);

  const canAccessSettings =
    userRole === "admin" || userRole === "commercial";

  useEffect(() => {
    let active = true;

    async function loadUser() {
      try {
        setLoading(true);

        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (!active) return;

        if (authError || !user) {
          setUserName("Non connecté");
          setUserRole(null);
          setUserRoleLabel("Visiteur");
          setOrganizationName("Aucune organisation");
          setInitials("?");
          setLoading(false);
          return;
        }

        const name =
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          user.user_metadata?.display_name ||
          user.email?.split("@")[0] ||
          "Utilisateur";

        const nameParts = String(name).trim().split(/\s+/);

        const avatarInitials =
          nameParts.length > 1
            ? `${nameParts[0][0]}${nameParts[nameParts.length - 1][0]}`
            : nameParts[0]?.slice(0, 2) || "U";

        setUserName(String(name));
        setInitials(avatarInitials.toUpperCase());

        const { data: membership, error: membershipError } =
          await supabase
            .from("organization_members")
            .select("role, organization_id")
            .eq("user_id", user.id)
            .maybeSingle();

        if (!active) return;

        if (membershipError) {
          console.error(
            "Erreur récupération du rôle :",
            membershipError
          );

          setUserRole(null);
          setUserRoleLabel("Rôle indisponible");
          setOrganizationName("Organisation indisponible");
          setLoading(false);
          return;
        }

        if (!membership) {
          setUserRole(null);
          setUserRoleLabel("Sans rôle");
          setOrganizationName("Aucune organisation");
          setLoading(false);
          return;
        }

        const role = membership.role as UserRole;

        if (!["admin", "commercial", "comptable"].includes(role)) {
          setUserRole(null);
          setUserRoleLabel("Rôle non reconnu");
          setLoading(false);
          return;
        }

        setUserRole(role);
        setUserRoleLabel(roleLabels[role]);

        const { data: organization, error: organizationError } =
          await supabase
            .from("organizations")
            .select("name")
            .eq("id", membership.organization_id)
            .maybeSingle();

        if (!active) return;

        if (organizationError) {
          console.error(
            "Erreur récupération de l'organisation :",
            organizationError
          );

          setOrganizationName("Organisation indisponible");
        } else {
          setOrganizationName(
            organization?.name || "Mon organisation"
          );
        }
      } catch (error) {
        if (!active) return;

        console.error("Erreur chargement utilisateur :", error);

        setUserName("Utilisateur");
        setUserRole(null);
        setUserRoleLabel("Rôle indisponible");
        setOrganizationName("Organisation indisponible");
        setInitials("U");
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      void loadUser();
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  async function handleLogout() {
    if (signingOut) return;

    setSigningOut(true);

    try {
      const { error } = await supabase.auth.signOut();

      if (error) {
        console.error("Erreur de déconnexion :", error.message);
        setSigningOut(false);
        return;
      }

      router.replace("/login");
      router.refresh();
    } catch (error) {
      console.error("Erreur de déconnexion :", error);
      setSigningOut(false);
    }
  }

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-slate-200 bg-white p-5 md:flex">

      {/* LOGO */}
      <Link href="/" className="mb-9 flex items-center gap-3 px-1">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-600 text-xl font-bold text-white shadow-lg shadow-violet-200">
          N
        </div>

        <div>
          <h2 className="text-xl font-extrabold tracking-tight">
            Nexora<span className="text-violet-600">.</span>
          </h2>

          <p className="text-[10px] font-semibold tracking-[2px] text-slate-400">
            BUSINESS SUITE
          </p>
        </div>
      </Link>

      {/* ORGANISATION */}
      <div className="mb-8 rounded-xl border border-slate-100 bg-slate-50 p-3">
        <p className="text-xs text-slate-400">
          Espace de travail
        </p>

        <p className="mt-1 truncate font-semibold">
          {organizationName}
        </p>

        <p className="mt-1 text-xs text-emerald-600">
          ● Espace professionnel
        </p>
      </div>

      {/* NAVIGATION DYNAMIQUE */}
      <nav className="flex-1 space-y-7 overflow-y-auto">

        {loading ? (
          <p className="px-3 text-sm text-slate-400">
            Chargement du menu...
          </p>
        ) : (
          filteredNavigation.map((group) => (
            <div key={group.title}>
              <p className="mb-3 px-3 text-[10px] font-bold tracking-widest text-slate-400">
                {group.title}
              </p>

              <div className="space-y-1">
                {group.items.map((item) => {
                  const isActive =
                    item.href === "/"
                      ? pathname === "/"
                      : pathname === item.href ||
                        pathname.startsWith(`${item.href}/`);

                  if (item.enabled === false) {
                    return (
                      <div
                        key={item.href}
                        aria-disabled="true"
                        title="Cette fonctionnalité sera bientôt disponible"
                        className="flex cursor-not-allowed items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-300"
                      >
                        <span className="w-5 text-center text-lg">
                          {item.icon}
                        </span>
                        <span className="flex-1">{item.label}</span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                          Bientôt
                        </span>
                      </div>
                    );
                  }

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${
                        isActive
                          ? "bg-violet-50 font-semibold text-violet-700"
                          : "text-slate-500 hover:bg-slate-50 hover:text-violet-700"
                      }`}
                    >
                      <span className="w-5 text-center text-lg">
                        {item.icon}
                      </span>

                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </nav>

      {/* PARAMÈTRES */}
      {!loading && canAccessSettings && (
        <Link
          href="/parametres"
          className={`mb-2 flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${
            pathname === "/parametres"
              ? "bg-violet-50 text-violet-700"
              : "text-slate-500 hover:bg-slate-50 hover:text-violet-700"
          }`}
        >
          <span className="text-lg">⚙</span>
          Paramètres
        </Link>
      )}

      {/* PROFIL UTILISATEUR */}
      <div className="mt-3 flex items-center gap-3 border-t border-slate-100 pt-5">

        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-100 font-bold text-violet-700">
          {initials}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-800">
            {userName}
          </p>

          <p className="truncate text-xs text-slate-400">
            {userRoleLabel}
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          disabled={signingOut}
          title="Se déconnecter"
          aria-label="Se déconnecter"
          className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
        >
          ↪
        </button>
      </div>
    </aside>
  );
}
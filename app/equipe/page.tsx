"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Users,
  UserPlus,
  RefreshCw,
  ShieldCheck,
  BriefcaseBusiness,
  Calculator,
  AlertCircle,
  Mail,
  Building2,
  Send,
  Loader2,
  Plus,
  Trash2,
  Crown,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";

import { createSupabaseBrowserClient } from "../../lib/supabase-browser";

type Role = "admin" | "commercial" | "comptable" | string;
type TeamRole = "manager" | "member";

type TeamMember = {
  id: string;
  user_id: string;
  organization_id: string;
  role: Role;
  created_at: string;
  email: string | null;
  full_name: string;
};

type Team = {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
};

type TeamAssignment = {
  id: string;
  team_id: string;
  user_id: string;
  team_role: TeamRole;
};

const roleLabels: Record<string, string> = {
  admin: "Administrateur",
  commercial: "Commercial",
  comptable: "Comptable",
};

const roleStyles: Record<string, string> = {
  admin: "bg-violet-50 text-violet-700 ring-violet-200",
  commercial: "bg-blue-50 text-blue-700 ring-blue-200",
  comptable: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length > 1) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  return (parts[0]?.slice(0, 2) || "U").toUpperCase();
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export default function EquipePage() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);

  const [members, setMembers] = useState<TeamMember[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [assignments, setAssignments] = useState<TeamAssignment[]>([]);

  const [organizationName, setOrganizationName] = useState("Mon organisation");
  const [organizationId, setOrganizationId] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");
  const [currentRole, setCurrentRole] = useState("");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processing, setProcessing] = useState(false);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Invitations
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"commercial" | "comptable">(
    "commercial"
  );
  const [sendingInvite, setSendingInvite] = useState(false);

  // Création d'équipe
  const [teamName, setTeamName] = useState("");
  const [teamDescription, setTeamDescription] = useState("");

  // Affectation
  const [selectedTeam, setSelectedTeam] = useState("");
  const [selectedMember, setSelectedMember] = useState("");
  const [selectedTeamRole, setSelectedTeamRole] =
    useState<TeamRole>("member");

  const isAdmin = currentRole === "admin";

  const showNotice = (message: string) => {
    setError("");
    setNotice(message);
  };

  const showError = (message: string) => {
    setNotice("");
    setError(message);
  };

  // Charger les données de l'organisation
  const loadTeam = useCallback(
    async (refresh = false) => {
      if (refresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError("");

      try {
        const { data: authData, error: authError } =
          await supabase.auth.getUser();

        if (authError) throw authError;

        const user = authData.user;

        if (!user) {
          throw new Error("Connecte-toi pour consulter ton équipe.");
        }

        setCurrentUserId(user.id);

        const { data: membership, error: membershipError } =
          await supabase
            .from("organization_members")
            .select("organization_id, role")
            .eq("user_id", user.id)
            .maybeSingle();

        if (membershipError) throw membershipError;

        if (!membership) {
          throw new Error(
            "Aucune organisation n'est associée à ce compte."
          );
        }

        setOrganizationId(membership.organization_id);
        setCurrentRole(membership.role);

        const [
          membersResult,
          organizationResult,
          teamsResult,
        ] = await Promise.all([
          supabase
            .from("organization_members")
            .select("id,user_id,organization_id,role,created_at")
            .eq("organization_id", membership.organization_id)
            .order("created_at", { ascending: true }),

          supabase
            .from("organizations")
            .select("name")
            .eq("id", membership.organization_id)
            .maybeSingle(),

          supabase
            .from("teams")
            .select("id,name,description,created_at")
            .eq("organization_id", membership.organization_id)
            .order("created_at", { ascending: false }),
        ]);

        if (membersResult.error) throw membersResult.error;
        if (organizationResult.error) throw organizationResult.error;
        if (teamsResult.error) throw teamsResult.error;

        const rows = membersResult.data ?? [];

        const enriched: TeamMember[] = rows.map((row) => ({
          ...row,
          email: row.user_id === user.id ? user.email ?? null : null,
          full_name:
            row.user_id === user.id
              ? String(
                  user.user_metadata?.full_name ||
                    user.user_metadata?.name ||
                    user.email?.split("@")[0] ||
                    "Utilisateur"
                )
              : "Collaborateur",
        }));

        setMembers(enriched);
        setTeams((teamsResult.data ?? []) as Team[]);

        setOrganizationName(
          organizationResult.data?.name || "Mon organisation"
        );

        const teamIds = (teamsResult.data ?? []).map((team) => team.id);

        if (teamIds.length > 0) {
          const { data: assignmentRows, error: assignmentError } =
            await supabase
              .from("team_members")
              .select("id,team_id,user_id,team_role")
              .in("team_id", teamIds);

          if (assignmentError) throw assignmentError;

          setAssignments(
            (assignmentRows ?? []) as TeamAssignment[]
          );
        } else {
          setAssignments([]);
        }
      } catch (err) {
        console.error("Erreur de chargement :", err);

        showError(
          err instanceof Error
            ? err.message
            : "Impossible de charger les données."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [supabase]
  );

  useEffect(() => {
    void loadTeam();
  }, [loadTeam]);

  // Envoyer une invitation
  const handleInvite = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!inviteEmail.trim()) {
      showError("Veuillez saisir une adresse e-mail.");
      return;
    }

    setSendingInvite(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/team/invitations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: inviteEmail.trim().toLowerCase(),
          role: inviteRole,
        }),
      });

      const responseText = await response.text();

      let result: { error?: string; message?: string } = {};

      try {
        result = JSON.parse(responseText);
      } catch {
        console.error("Réponse API non JSON :", responseText);
      }

      if (!response.ok) {
        throw new Error(
          result.error ||
            result.message ||
            `Erreur serveur (${response.status}).`
        );
      }

      showNotice(`Invitation envoyée à ${inviteEmail.trim()}.`);

      setInviteEmail("");
      setInviteRole("commercial");

      await loadTeam(true);
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : "Erreur lors de l'envoi de l'invitation."
      );
    } finally {
      setSendingInvite(false);
    }
  };

  // Créer une équipe
  const handleCreateTeam = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!isAdmin || !organizationId) return;

    if (!teamName.trim()) {
      showError("Le nom de l'équipe est obligatoire.");
      return;
    }

    setProcessing(true);
    setError("");
    setNotice("");

    try {
      const { error: insertError } = await supabase.from("teams").insert({
        organization_id: organizationId,
        name: teamName.trim(),
        description: teamDescription.trim() || null,
      });

      if (insertError) throw insertError;

      setTeamName("");
      setTeamDescription("");

      showNotice("L'équipe a été créée avec succès.");

      await loadTeam(true);
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : "Impossible de créer cette équipe."
      );
    } finally {
      setProcessing(false);
    }
  };

  // Affecter un collaborateur à une équipe
  const handleAssignMember = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();

    if (!isAdmin) return;

    if (!selectedTeam || !selectedMember) {
      showError("Sélectionne une équipe et un collaborateur.");
      return;
    }

    setProcessing(true);
    setError("");
    setNotice("");

    try {
      const existingAssignment = assignments.find(
        (assignment) =>
          assignment.team_id === selectedTeam &&
          assignment.user_id === selectedMember
      );

      // Si le collaborateur est déjà membre de cette équipe
      if (existingAssignment) {
        if (existingAssignment.team_role === selectedTeamRole) {
          throw new Error("Ce collaborateur possède déjà ce rôle dans l'équipe.");
        }

        if (selectedTeamRole === "manager") {
          const currentManager = assignments.find(
            (assignment) =>
              assignment.team_id === selectedTeam &&
              assignment.team_role === "manager"
          );

          if (currentManager) {
            const { error: demoteError } = await supabase
              .from("team_members")
              .update({ team_role: "member" })
              .eq("id", currentManager.id);

            if (demoteError) throw demoteError;
          }
        }

        const { error: updateError } = await supabase
          .from("team_members")
          .update({ team_role: selectedTeamRole })
          .eq("id", existingAssignment.id);

        if (updateError) throw updateError;
      } else {
        if (selectedTeamRole === "manager") {
          const currentManager = assignments.find(
            (assignment) =>
              assignment.team_id === selectedTeam &&
              assignment.team_role === "manager"
          );

          if (currentManager) {
            const { error: demoteError } = await supabase
              .from("team_members")
              .update({ team_role: "member" })
              .eq("id", currentManager.id);

            if (demoteError) throw demoteError;
          }
        }

        const { error: insertError } = await supabase
          .from("team_members")
          .insert({
            team_id: selectedTeam,
            user_id: selectedMember,
            team_role: selectedTeamRole,
          });

        if (insertError) throw insertError;
      }

      setSelectedMember("");
      setSelectedTeamRole("member");

      showNotice("Le collaborateur a été affecté à l'équipe.");

      await loadTeam(true);
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : "Impossible d'affecter ce collaborateur."
      );

      await loadTeam(true);
    } finally {
      setProcessing(false);
    }
  };

  // Retirer un collaborateur d'une équipe
  const handleRemoveMember = async (assignmentId: string) => {
    if (!isAdmin) return;

    const confirmed = window.confirm(
      "Veux-tu vraiment retirer ce collaborateur de cette équipe ?"
    );

    if (!confirmed) return;

    setProcessing(true);

    try {
      const { error: deleteError } = await supabase
        .from("team_members")
        .delete()
        .eq("id", assignmentId);

      if (deleteError) throw deleteError;

      showNotice("Le collaborateur a été retiré de l'équipe.");

      await loadTeam(true);
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : "Impossible de retirer ce collaborateur."
      );
    } finally {
      setProcessing(false);
    }
  };

  // Supprimer une équipe
  const handleDeleteTeam = async (team: Team) => {
    if (!isAdmin) return;

    const confirmed = window.confirm(
      `Supprimer l'équipe "${team.name}" ? Ses affectations seront également supprimées.`
    );

    if (!confirmed) return;

    setProcessing(true);

    try {
      const { error: deleteError } = await supabase
        .from("teams")
        .delete()
        .eq("id", team.id);

      if (deleteError) throw deleteError;

      showNotice("L'équipe a été supprimée.");

      await loadTeam(true);
    } catch (err) {
      showError(
        err instanceof Error
          ? err.message
          : "Impossible de supprimer cette équipe."
      );
    } finally {
      setProcessing(false);
    }
  };

  const roleCounts = useMemo(
    () => ({
      admin: members.filter((member) => member.role === "admin").length,
      commercial: members.filter(
        (member) => member.role === "commercial"
      ).length,
      comptable: members.filter(
        (member) => member.role === "comptable"
      ).length,
    }),
    [members]
  );

  const getMemberName = (userId: string) => {
    const member = members.find((item) => item.user_id === userId);

    return member?.full_name || "Collaborateur";
  };

  const availableMembers = members.filter(
    (member) => !assignments.some(
      (assignment) =>
        assignment.team_id === selectedTeam &&
        assignment.user_id === member.user_id
    )
  );

  return (
    <main className="min-h-screen bg-slate-50/80 px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-7">

        {/* EN-TÊTE */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-violet-600">
              <Users size={16} />
              Gestion de l'organisation
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-slate-950">
              Équipe
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Organise tes collaborateurs et gère les équipes de{" "}
              {organizationName}.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadTeam(true)}
            disabled={loading || refreshing}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              size={16}
              className={refreshing ? "animate-spin" : ""}
            />
            Actualiser
          </button>
        </header>

        {/* MESSAGES */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            <AlertCircle size={19} className="shrink-0" />
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError("")}
              className="ml-auto"
            >
              <X size={17} />
            </button>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
          >
            {notice}
          </div>
        )}

        {/* STATISTIQUES */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <SummaryCard
            title="Collaborateurs"
            value={String(members.length)}
            icon={<Users size={20} />}
            tone="violet"
          />

          <SummaryCard
            title="Administrateurs"
            value={String(roleCounts.admin)}
            icon={<ShieldCheck size={20} />}
            tone="violet"
          />

          <SummaryCard
            title="Commerciaux"
            value={String(roleCounts.commercial)}
            icon={<BriefcaseBusiness size={20} />}
            tone="blue"
          />

          <SummaryCard
            title="Comptables"
            value={String(roleCounts.comptable)}
            icon={<Calculator size={20} />}
            tone="emerald"
          />

          <SummaryCard
            title="Équipes"
            value={String(teams.length)}
            icon={<UsersRound size={20} />}
            tone="blue"
          />
        </section>

        {/* GESTION DES ÉQUIPES */}
        <section className="space-y-5">
          <div>
            <h2 className="text-xl font-bold text-slate-950">
              Gestion des équipes
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Crée des groupes de travail et organise tes collaborateurs.
            </p>
          </div>

          {/* FORMULAIRES ADMIN */}
          {isAdmin && (
            <div className="grid gap-5 lg:grid-cols-2">

              {/* CRÉER UNE ÉQUIPE */}
              <form
                onSubmit={handleCreateTeam}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
              >
                <div className="mb-5 flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                    <Plus size={21} />
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-950">
                      Créer une équipe
                    </h3>
                    <p className="text-xs text-slate-500">
                      Ajouter un nouveau groupe de travail.
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="team-name"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Nom de l'équipe
                    </label>

                    <input
                      id="team-name"
                      type="text"
                      required
                      maxLength={80}
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      placeholder="Ex : Équipe commerciale"
                      className="h-12 w-full rounded-xl border border-slate-200 px-4 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="team-description"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Description
                    </label>

                    <textarea
                      id="team-description"
                      rows={3}
                      maxLength={300}
                      value={teamDescription}
                      onChange={(e) =>
                        setTeamDescription(e.target.value)
                      }
                      placeholder="Décris brièvement le rôle de cette équipe..."
                      className="w-full rounded-xl border border-slate-200 p-4 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={processing || !teamName.trim()}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
                  >
                    {processing ? (
                      <Loader2 size={17} className="animate-spin" />
                    ) : (
                      <Plus size={17} />
                    )}
                    Créer l'équipe
                  </button>
                </div>
              </form>

              {/* AFFECTER UN MEMBRE */}
              <form
                onSubmit={handleAssignMember}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
              >
                <div className="mb-5 flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                    <UserPlus size={21} />
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-950">
                      Affecter un collaborateur
                    </h3>
                    <p className="text-xs text-slate-500">
                      Ajouter un membre ou désigner un manager.
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="selected-team"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Équipe
                    </label>

                    <select
                      id="selected-team"
                      required
                      value={selectedTeam}
                      onChange={(e) => {
                        setSelectedTeam(e.target.value);
                        setSelectedMember("");
                      }}
                      className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-violet-500"
                    >
                      <option value="">Sélectionner une équipe</option>

                      {teams.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="selected-member"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Collaborateur
                    </label>

                    <select
                      id="selected-member"
                      required
                      value={selectedMember}
                      onChange={(e) => setSelectedMember(e.target.value)}
                      disabled={!selectedTeam}
                      className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-violet-500 disabled:bg-slate-50"
                    >
                      <option value="">Sélectionner un collaborateur</option>

                      {availableMembers.map((member) => (
                        <option
                          key={member.user_id}
                          value={member.user_id}
                        >
                          {member.full_name} —{" "}
                          {roleLabels[member.role] || member.role}
                        </option>
                      ))}
                    </select>

                    {selectedTeam && availableMembers.length === 0 && (
                      <p className="mt-2 text-xs text-slate-500">
                        Tous les collaborateurs sont déjà dans cette équipe.
                        Tu peux modifier leur rôle depuis la liste des équipes.
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="team-role"
                      className="mb-2 block text-sm font-semibold text-slate-700"
                    >
                      Fonction dans l'équipe
                    </label>

                    <select
                      id="team-role"
                      value={selectedTeamRole}
                      onChange={(e) =>
                        setSelectedTeamRole(e.target.value as TeamRole)
                      }
                      className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-violet-500"
                    >
                      <option value="member">Membre</option>
                      <option value="manager">Manager</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={
                      processing ||
                      !selectedTeam ||
                      !selectedMember ||
                      members.length === 0
                    }
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {processing ? (
                      <Loader2 size={17} className="animate-spin" />
                    ) : (
                      <UserPlus size={17} />
                    )}
                    Affecter le collaborateur
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* LISTE DES ÉQUIPES */}
          {loading ? (
            <div className="grid gap-5 md:grid-cols-2">
              {[1, 2].map((item) => (
                <div
                  key={item}
                  className="h-64 animate-pulse rounded-2xl bg-slate-200"
                />
              ))}
            </div>
          ) : teams.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <UsersRound
                size={36}
                className="mx-auto text-slate-300"
              />

              <h3 className="mt-4 font-bold text-slate-800">
                Aucune équipe créée
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                {isAdmin
                  ? "Crée ta première équipe pour commencer à organiser tes collaborateurs."
                  : "Aucune équipe n'est encore disponible dans ton organisation."}
              </p>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {teams.map((team) => {
                const teamAssignments = assignments.filter(
                  (assignment) => assignment.team_id === team.id
                );

                const manager = teamAssignments.find(
                  (assignment) => assignment.team_role === "manager"
                );

                return (
                  <article
                    key={team.id}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                  >
                    <div className="border-b border-slate-100 p-5 sm:p-6">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                            <UsersRound size={23} />
                          </div>

                          <div>
                            <h3 className="font-bold text-slate-950">
                              {team.name}
                            </h3>

                            <p className="mt-1 text-xs text-slate-500">
                              {teamAssignments.length} collaborateur(s)
                            </p>
                          </div>
                        </div>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteTeam(team)}
                            disabled={processing}
                            title="Supprimer l'équipe"
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 size={17} />
                          </button>
                        )}
                      </div>

                      {team.description && (
                        <p className="mt-4 text-sm leading-6 text-slate-500">
                          {team.description}
                        </p>
                      )}
                    </div>

                    <div className="p-5 sm:p-6">
                      <div className="mb-4 flex items-center justify-between">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Membres de l'équipe
                        </h4>

                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                          {teamAssignments.length}
                        </span>
                      </div>

                      {manager && (
                        <div className="mb-4 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                            <Crown size={17} />
                          </div>

                          <div>
                            <p className="text-xs font-bold text-amber-800">
                              Manager
                            </p>
                            <p className="text-sm font-semibold text-slate-800">
                              {getMemberName(manager.user_id)}
                            </p>
                          </div>
                        </div>
                      )}

                      {teamAssignments.length === 0 ? (
                        <div className="rounded-xl bg-slate-50 p-5 text-center">
                          <UserRound
                            size={24}
                            className="mx-auto text-slate-300"
                          />
                          <p className="mt-2 text-sm text-slate-500">
                            Aucun collaborateur affecté.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {teamAssignments.map((assignment) => {
                            const isManager =
                              assignment.team_role === "manager";

                            return (
                              <div
                                key={assignment.id}
                                className="flex items-center gap-3 rounded-xl border border-slate-100 p-3"
                              >
                                <div
                                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                                    isManager
                                      ? "bg-amber-100 text-amber-700"
                                      : "bg-violet-100 text-violet-700"
                                  }`}
                                >
                                  {initials(
                                    getMemberName(assignment.user_id)
                                  )}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-semibold text-slate-800">
                                    {getMemberName(assignment.user_id)}
                                    {assignment.user_id === currentUserId && (
                                      <span className="ml-1 text-xs font-normal text-slate-400">
                                        (Vous)
                                      </span>
                                    )}
                                  </p>

                                  <p className="mt-0.5 text-xs text-slate-500">
                                    {isManager ? "Manager" : "Membre"}
                                  </p>
                                </div>

                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleRemoveMember(assignment.id)
                                    }
                                    disabled={processing}
                                    title="Retirer de l'équipe"
                                    className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                                  >
                                    <X size={16} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* MEMBRES DE L'ORGANISATION */}
        <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className="text-lg font-bold text-slate-950">
                Membres de l'organisation
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Les collaborateurs enregistrés dans ton espace de travail.
              </p>
            </div>

            <span className="inline-flex w-fit items-center gap-2 rounded-full bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700">
              <Building2 size={14} />
              {organizationName}
            </span>
          </div>

          {loading ? (
            <div className="p-6">
              <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : members.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Aucun membre trouvé.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[650px] text-left">
                <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-6 py-4 font-semibold">Membre</th>
                    <th className="px-6 py-4 font-semibold">Rôle</th>
                    <th className="px-6 py-4 font-semibold">Date d'ajout</th>
                    <th className="px-6 py-4 font-semibold">Statut</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {members.map((member) => (
                    <tr
                      key={member.id}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-100 text-sm font-bold text-violet-700">
                            {initials(member.full_name)}
                          </div>

                          <div>
                            <p className="font-semibold text-slate-800">
                              {member.full_name}
                              {member.user_id === currentUserId && (
                                <span className="ml-1 text-xs font-normal text-slate-400">
                                  (Vous)
                                </span>
                              )}
                            </p>

                            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                              <Mail size={12} />
                              {member.email || "Adresse masquée"}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1.5 text-xs font-semibold ring-1 ring-inset ${
                            roleStyles[member.role] ||
                            "bg-slate-100 text-slate-600 ring-slate-200"
                          }`}
                        >
                          {roleLabels[member.role] || member.role}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-600">
                        {formatDate(member.created_at)}
                      </td>

                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          Actif
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="border-t border-slate-100 px-6 py-4 text-xs text-slate-500">
            {members.length} membre(s) enregistré(s).
          </div>
        </section>

        {/* INVITATIONS */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
              <UserPlus size={20} />
            </div>

            <div>
              <h2 className="text-lg font-bold text-slate-950">
                Inviter un collaborateur
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Ajoute un nouveau collaborateur à ton organisation.
                L'invitation expire après 72 heures.
              </p>
            </div>
          </div>

          {isAdmin ? (
            <form onSubmit={handleInvite} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="invite-email"
                  className="mb-2 block text-sm font-semibold text-slate-700"
                >
                  Adresse e-mail
                </label>

                <input
                  id="invite-email"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="collaborateur@exemple.com"
                  autoComplete="email"
                  className="h-12 w-full rounded-xl border border-slate-200 px-4 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
                />
              </div>

              <div>
                <label
                  htmlFor="invite-role"
                  className="mb-2 block text-sm font-semibold text-slate-700"
                >
                  Rôle du collaborateur
                </label>

                <select
                  id="invite-role"
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(
                      e.target.value as "commercial" | "comptable"
                    )
                  }
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-violet-500"
                >
                  <option value="commercial">Commercial</option>
                  <option value="comptable">Comptable</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={sendingInvite || !inviteEmail.trim()}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-violet-600 px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {sendingInvite ? (
                  <>
                    <Loader2 size={17} className="animate-spin" />
                    Envoi en cours...
                  </>
                ) : (
                  <>
                    <Send size={17} />
                    Envoyer l'invitation
                  </>
                )}
              </button>
            </form>
          ) : (
            <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
              Seul un administrateur peut inviter de nouveaux collaborateurs.
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

// CARTE STATISTIQUE
function SummaryCard({
  title,
  value,
  icon,
  tone,
}: {
  title: string;
  value: string;
  icon: React.ReactNode;
  tone: "violet" | "blue" | "emerald";
}) {
  const tones = {
    violet: "bg-violet-50 text-violet-700",
    blue: "bg-blue-50 text-blue-700",
    emerald: "bg-emerald-50 text-emerald-700",
  };

  return (
    <article className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{title}</p>

        <div
          className={`flex h-10 w-10 items-center justify-center rounded-xl ${tones[tone]}`}
        >
          {icon}
        </div>
      </div>

      <p className="mt-3 text-2xl font-bold tracking-tight text-slate-950">
        {value}
      </p>
    </article>
  );
}
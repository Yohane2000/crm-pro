"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Wallet,
  TrendingDown,
  CalendarDays,
  Plus,
  Search,
  Filter,
  RefreshCw,
  Pencil,
  Trash2,
  X,
  ReceiptText,
  Building2,
  CreditCard,
  Banknote,
  CircleDollarSign,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import { createSupabaseBrowserClient } from "../../lib/supabase-browser";

type Role = "admin" | "comptable" | "commercial";

type Expense = {
  id: string;
  organization_id: string;
  user_id: string;
  title: string;
  category: string;
  amount: number | string;
  expense_date: string;
  payment_method: string | null;
  description: string | null;
  receipt_url: string | null;
  created_at: string;
};

type ExpenseForm = {
  title: string;
  category: string;
  amount: string;
  expense_date: string;
  payment_method: string;
  description: string;
  receipt_url: string;
};

const CATEGORIES = [
  "Salaires",
  "Loyer",
  "Transport",
  "Fournitures",
  "Abonnements",
  "Marketing",
  "Télécommunications",
  "Électricité et eau",
  "Entretien",
  "Déplacements",
  "Taxes et impôts",
  "Autres",
];

const METHODS = ["Espèces", "Virement", "Carte bancaire", "Mobile Money", "Chèque", "Autre"];

const EMPTY_FORM: ExpenseForm = {
  title: "",
  category: "Autres",
  amount: "",
  expense_date: new Date().toLocaleDateString("en-CA"),
  payment_method: "Virement",
  description: "",
  receipt_url: "",
};

const money = (value: number) =>
  new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "XOF",
    maximumFractionDigits: 0,
  }).format(value || 0);

const dateLabel = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-violet-400 focus:ring-4 focus:ring-violet-100";

export default function DepensesPage() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [role, setRole] = useState<Role | null>(null);
  const [organizationId, setOrganizationId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("Toutes");
  const [period, setPeriod] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [form, setForm] = useState<ExpenseForm>(EMPTY_FORM);
  const [confirmDelete, setConfirmDelete] = useState<Expense | null>(null);

  const canView = role === "admin" || role === "comptable";
  const canAdd = canView;
  const canManage = role === "admin";

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;
      if (!user) throw new Error("Session expirée. Reconnecte-toi.");

      const { data: membership, error: membershipError } = await supabase
        .from("organization_members")
        .select("organization_id, role")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();

      if (membershipError) throw membershipError;
      if (!membership?.organization_id) {
        throw new Error("Aucune organisation n'est associée à ce compte.");
      }

      const currentRole = membership.role as Role;
      setRole(currentRole);
      setOrganizationId(membership.organization_id);

      if (currentRole !== "admin" && currentRole !== "comptable") {
        setExpenses([]);
        return;
      }

      const { data, error: expensesError } = await supabase
        .from("expenses")
        .select(
          "id, organization_id, user_id, title, category, amount, expense_date, payment_method, description, receipt_url, created_at"
        )
        .eq("organization_id", membership.organization_id)
        .order("expense_date", { ascending: false });

      if (expensesError) throw expensesError;
      setExpenses((data ?? []) as Expense[]);
    } catch (err) {
      console.error("Chargement des dépenses :", err);
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger les dépenses."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredExpenses = useMemo(() => {
    const now = new Date();
    return expenses.filter((expense) => {
      const text = `${expense.title} ${expense.category} ${expense.payment_method ?? ""} ${expense.description ?? ""}`.toLowerCase();
      const matchesSearch = text.includes(search.toLowerCase());
      const matchesCategory =
        categoryFilter === "Toutes" || expense.category === categoryFilter;

      const expenseDate = new Date(`${expense.expense_date}T00:00:00`);
      let matchesPeriod = true;
      if (period === "month") {
        matchesPeriod =
          expenseDate.getMonth() === now.getMonth() &&
          expenseDate.getFullYear() === now.getFullYear();
      } else if (period === "year") {
        matchesPeriod = expenseDate.getFullYear() === now.getFullYear();
      }

      return matchesSearch && matchesCategory && matchesPeriod;
    });
  }, [expenses, search, categoryFilter, period]);

  const currentMonthTotal = useMemo(() => {
    const now = new Date();
    return expenses.reduce((sum, item) => {
      const date = new Date(`${item.expense_date}T00:00:00`);
      return date.getMonth() === now.getMonth() &&
        date.getFullYear() === now.getFullYear()
        ? sum + Number(item.amount || 0)
        : sum;
    }, 0);
  }, [expenses]);

  const totalExpenses = expenses.reduce(
    (sum, item) => sum + Number(item.amount || 0),
    0
  );

  const averageExpense =
    expenses.length > 0 ? totalExpenses / expenses.length : 0;

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, expense_date: new Date().toLocaleDateString("en-CA") });
    setError("");
    setMessage("");
    setModalOpen(true);
  };

  const openEdit = (expense: Expense) => {
    if (!canManage) return;
    setEditing(expense);
    setForm({
      title: expense.title,
      category: expense.category,
      amount: String(expense.amount),
      expense_date: expense.expense_date,
      payment_method: expense.payment_method ?? "Virement",
      description: expense.description ?? "",
      receipt_url: expense.receipt_url ?? "",
    });
    setError("");
    setMessage("");
    setModalOpen(true);
  };

  const saveExpense = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");

    if (!canAdd || (editing && !canManage)) {
      setError("Ton rôle ne permet pas cette opération.");
      return;
    }

    const amount = Number(form.amount);
    if (!form.title.trim()) {
      setError("Saisis l'intitulé de la dépense.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Le montant doit être supérieur à zéro.");
      return;
    }
    if (!organizationId) {
      setError("Organisation introuvable. Actualise la page.");
      return;
    }

    setSaving(true);
    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;
      if (!user) throw new Error("Session expirée. Reconnecte-toi.");

      const payload = {
        organization_id: organizationId,
        user_id: editing?.user_id ?? user.id,
        title: form.title.trim(),
        category: form.category,
        amount,
        expense_date: form.expense_date,
        payment_method: form.payment_method || null,
        description: form.description.trim() || null,
        receipt_url: form.receipt_url.trim() || null,
      };

      if (editing) {
        const { error: updateError } = await supabase
          .from("expenses")
          .update(payload)
          .eq("id", editing.id)
          .eq("organization_id", organizationId);
        if (updateError) throw updateError;
        setMessage("Dépense modifiée avec succès.");
      } else {
        const { error: insertError } = await supabase
          .from("expenses")
          .insert({ ...payload, user_id: user.id });
        if (insertError) throw insertError;
        setMessage("Dépense enregistrée avec succès.");
      }

      setModalOpen(false);
      setEditing(null);
      await loadData();
    } catch (err) {
      console.error("Enregistrement de la dépense :", err);
      setError(
        err instanceof Error
          ? err.message
          : "Impossible d'enregistrer cette dépense."
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteExpense = async () => {
    if (!confirmDelete || !canManage) return;
    setSaving(true);
    setError("");
    try {
      const { error: deleteError } = await supabase
        .from("expenses")
        .delete()
        .eq("id", confirmDelete.id)
        .eq("organization_id", organizationId);

      if (deleteError) throw deleteError;
      setConfirmDelete(null);
      setMessage("Dépense supprimée.");
      await loadData();
    } catch (err) {
      console.error("Suppression de la dépense :", err);
      setError(
        err instanceof Error ? err.message : "Suppression impossible."
      );
    } finally {
      setSaving(false);
    }
  };

  if (!loading && role === "commercial") {
    return (
      <main className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-4 text-xl font-bold text-slate-900">Accès non autorisé</h1>
          <p className="mt-2 text-sm text-slate-500">
            Ton rôle ne permet pas de consulter les dépenses de l'organisation.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50/80 p-4 md:p-7">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-violet-600">
              <Wallet size={15} /> Gestion financière
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
              Dépenses
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Suivez et contrôlez les sorties d'argent de votre organisation.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void loadData()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              <RefreshCw size={16} /> Actualiser
            </button>
            {canAdd && (
              <button
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-violet-700"
              >
                <Plus size={17} /> Ajouter une dépense
              </button>
            )}
          </div>
        </div>

        {message && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            <CheckCircle2 size={17} /> {message}
            <button className="ml-auto" onClick={() => setMessage("")}><X size={16} /></button>
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle size={17} /> <span>{error}</span>
            <button className="ml-auto" onClick={() => setError("")}><X size={16} /></button>
          </div>
        )}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Total des dépenses</span>
              <span className="rounded-xl bg-violet-50 p-2.5 text-violet-600"><Wallet size={19} /></span>
            </div>
            <p className="mt-4 text-2xl font-bold text-slate-900">{money(totalExpenses)}</p>
            <p className="mt-1 text-xs text-slate-400">{expenses.length} dépense(s) enregistrée(s)</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Dépenses du mois</span>
              <span className="rounded-xl bg-rose-50 p-2.5 text-rose-600"><TrendingDown size={19} /></span>
            </div>
            <p className="mt-4 text-2xl font-bold text-slate-900">{money(currentMonthTotal)}</p>
            <p className="mt-1 text-xs text-slate-400">Mois en cours</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:col-span-2 xl:col-span-1">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Dépense moyenne</span>
              <span className="rounded-xl bg-amber-50 p-2.5 text-amber-600"><CircleDollarSign size={19} /></span>
            </div>
            <p className="mt-4 text-2xl font-bold text-slate-900">{money(averageExpense)}</p>
            <p className="mt-1 text-xs text-slate-400">Moyenne par dépense enregistrée</p>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="font-semibold text-slate-900">Historique des dépenses</h2>
                <p className="mt-1 text-xs text-slate-500">
                  {filteredExpenses.length} résultat(s) affiché(s)
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="relative sm:col-span-1">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher..."
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-violet-400"
                  />
                </div>
                <div className="relative">
                  <Filter className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="w-full appearance-none rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-violet-400"
                  >
                    <option value="Toutes">Toutes catégories</option>
                    {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                  </select>
                </div>
                <select
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-400"
                >
                  <option value="all">Toute période</option>
                  <option value="month">Ce mois</option>
                  <option value="year">Cette année</option>
                </select>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-3 p-14 text-sm text-slate-500">
              <RefreshCw className="animate-spin" size={18} /> Chargement des dépenses...
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
                <ReceiptText size={25} />
              </div>
              <h3 className="mt-4 font-semibold text-slate-900">Aucune dépense trouvée</h3>
              <p className="mt-1 text-sm text-slate-500">
                {expenses.length === 0
                  ? "Commencez par enregistrer la première dépense de votre organisation."
                  : "Modifiez les filtres ou la recherche pour retrouver une dépense."}
              </p>
              {canAdd && expenses.length === 0 && (
                <button onClick={openCreate} className="mt-5 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700">
                  Ajouter une dépense
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5 font-semibold">Dépense</th>
                      <th className="px-5 py-3.5 font-semibold">Catégorie</th>
                      <th className="px-5 py-3.5 font-semibold">Date</th>
                      <th className="px-5 py-3.5 font-semibold">Paiement</th>
                      <th className="px-5 py-3.5 text-right font-semibold">Montant</th>
                      {canManage && <th className="px-5 py-3.5 text-right font-semibold">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredExpenses.map((expense) => (
                      <tr key={expense.id} className="transition hover:bg-slate-50/70">
                        <td className="px-5 py-4">
                          <div className="font-semibold text-slate-800">{expense.title}</div>
                          {expense.description && <div className="mt-1 max-w-xs truncate text-xs text-slate-400">{expense.description}</div>}
                          {expense.receipt_url && (
                            <a href={expense.receipt_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:underline">
                              Voir le justificatif <ExternalLink size={11} />
                            </a>
                          )}
                        </td>
                        <td className="px-5 py-4"><span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{expense.category}</span></td>
                        <td className="whitespace-nowrap px-5 py-4 text-slate-600">{dateLabel(expense.expense_date)}</td>
                        <td className="px-5 py-4 text-slate-600">{expense.payment_method || "—"}</td>
                        <td className="whitespace-nowrap px-5 py-4 text-right font-bold text-slate-900">{money(Number(expense.amount))}</td>
                        {canManage && (
                          <td className="px-5 py-4">
                            <div className="flex justify-end gap-1">
                              <button onClick={() => openEdit(expense)} title="Modifier" className="rounded-lg p-2 text-slate-500 hover:bg-violet-50 hover:text-violet-700"><Pencil size={16} /></button>
                              <button onClick={() => setConfirmDelete(expense)} title="Supprimer" className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="divide-y divide-slate-100 md:hidden">
                {filteredExpenses.map((expense) => (
                  <article key={expense.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{expense.title}</p>
                        <p className="mt-1 text-xs text-slate-500">{expense.category} · {dateLabel(expense.expense_date)}</p>
                      </div>
                      <p className="whitespace-nowrap font-bold text-slate-900">{money(Number(expense.amount))}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                      <span>{expense.payment_method || "Mode non précisé"}</span>
                      {expense.receipt_url && <a href={expense.receipt_url} target="_blank" rel="noreferrer" className="text-violet-600">Justificatif</a>}
                    </div>
                    {canManage && (
                      <div className="mt-3 flex gap-2">
                        <button onClick={() => openEdit(expense)} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700"><Pencil size={13} /> Modifier</button>
                        <button onClick={() => setConfirmDelete(expense)} className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-600"><Trash2 size={13} /> Supprimer</button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </>
          )}
          <div className="flex flex-col gap-1 border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <span>Les données affichées sont limitées par les règles de sécurité Supabase.</span>
            <span className="font-semibold text-slate-700">Total filtré : {money(filteredExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0))}</span>
          </div>
        </section>

        {role === "comptable" && (
          <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-xs leading-5 text-blue-800">
            <strong>Mode comptable :</strong> vous pouvez consulter les dépenses et en ajouter. La modification et la suppression sont réservées aux administrateurs.
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{editing ? "Modifier la dépense" : "Nouvelle dépense"}</h2>
                <p className="mt-0.5 text-xs text-slate-500">Renseignez les informations de la dépense.</p>
              </div>
              <button onClick={() => setModalOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={19} /></button>
            </div>
            <form onSubmit={saveExpense} className="space-y-4 p-6">
              {error && <div className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                  Intitulé de la dépense *
                  <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex. Achat de fournitures de bureau" className={inputClass} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Catégorie *
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputClass}>
                    {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Montant (FCFA) *
                  <input required min="1" step="1" type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0" className={inputClass} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Date de la dépense *
                  <input required type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} className={inputClass} />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  Mode de paiement
                  <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} className={inputClass}>
                    {METHODS.map((method) => <option key={method}>{method}</option>)}
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                  Lien du justificatif (facultatif)
                  <input type="url" value={form.receipt_url} onChange={(e) => setForm({ ...form, receipt_url: e.target.value })} placeholder="https://..." className={inputClass} />
                </label>
                <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                  Description / notes
                  <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Informations complémentaires..." className={inputClass} />
                </label>
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Annuler</button>
                <button disabled={saving} type="submit" className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60">
                  {saving ? "Enregistrement..." : editing ? "Enregistrer les modifications" : "Enregistrer la dépense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600"><Trash2 size={22} /></div>
            <h2 className="mt-4 text-center text-lg font-bold text-slate-900">Supprimer cette dépense ?</h2>
            <p className="mt-2 text-center text-sm text-slate-500">
              « {confirmDelete.title} » — {money(Number(confirmDelete.amount))}. Cette action est définitive.
            </p>
            <div className="mt-6 flex gap-2">
              <button onClick={() => setConfirmDelete(null)} className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600">Annuler</button>
              <button disabled={saving} onClick={() => void deleteExpense()} className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">{saving ? "Suppression..." : "Supprimer"}</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

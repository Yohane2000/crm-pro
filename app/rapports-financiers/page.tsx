"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Download,
  FileText,
  RefreshCw,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { createSupabaseBrowserClient } from "../../lib/supabase-browser";

type Payment = {
  id: string;
  amount: number | string;
  payment_date: string;
};

type Invoice = {
  id: string;
  total_amount: number | string;
  issue_date: string;
  status: string | null;
};

type Expense = {
  id: string;
  title: string;
  category: string;
  amount: number | string;
  expense_date: string;
};

type MonthSummary = {
  key: string;
  label: string;
  revenue: number;
  expenses: number;
};

const MONTHS = [
  "Jan", "Fév", "Mar", "Avr", "Mai", "Juin",
  "Juil", "Août", "Sep", "Oct", "Nov", "Déc",
];

function localDateString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function money(value: number) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "XOF",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

function numberValue(value: number | string | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function monthKey(date: string) {
  return date.slice(0, 7);
}

function monthLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  return `${MONTHS[month - 1] ?? ""} ${String(year).slice(-2)}`;
}

function downloadCsv(rows: (string | number)[][]) {
  const csv = rows
    .map((row) =>
      row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(";")
    )
    .join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `rapport-financier-${localDateString(new Date())}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function RapportsFinanciersPage() {
  const [supabase] = useState(() => createSupabaseBrowserClient());
  const [role, setRole] = useState<string | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [startDate, setStartDate] = useState(() => {
    const date = new Date();
    date.setMonth(date.getMonth() - 5);
    date.setDate(1);
    return localDateString(date);
  });
  const [endDate, setEndDate] = useState(() => localDateString(new Date()));

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Connecte-toi pour consulter les rapports financiers.");

      const { data: membership, error: membershipError } = await supabase
        .from("organization_members")
        .select("organization_id, role")
        .eq("user_id", user.id)
        .single();

      if (membershipError) throw membershipError;
      if (!membership?.organization_id) {
        throw new Error("Aucune organisation associée à ton compte.");
      }

      setRole(membership.role);

      if (membership.role !== "admin" && membership.role !== "comptable") {
        setPayments([]);
        setInvoices([]);
        setExpenses([]);
        return;
      }

      const [paymentResult, invoiceResult, expenseResult] = await Promise.all([
        supabase
          .from("payments")
          .select("id, amount, payment_date")
          .order("payment_date", { ascending: true }),
        supabase
          .from("invoices")
          .select("id, total_amount, issue_date, status")
          .order("issue_date", { ascending: true }),
        supabase
          .from("expenses")
          .select("id, title, category, amount, expense_date")
          .eq("organization_id", membership.organization_id)
          .order("expense_date", { ascending: true }),
      ]);

      if (paymentResult.error) throw paymentResult.error;
      if (invoiceResult.error) throw invoiceResult.error;
      if (expenseResult.error) throw expenseResult.error;

      setPayments((paymentResult.data ?? []) as Payment[]);
      setInvoices((invoiceResult.data ?? []) as Invoice[]);
      setExpenses((expenseResult.data ?? []) as Expense[]);
    } catch (err) {
      console.error("Chargement des rapports financiers :", err);
      setError(err instanceof Error ? err.message : "Impossible de charger les données financières.");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredPayments = useMemo(
    () => payments.filter((item) => item.payment_date >= startDate && item.payment_date <= endDate),
    [payments, startDate, endDate]
  );

  const filteredInvoices = useMemo(
    () => invoices.filter((item) =>
      item.issue_date >= startDate &&
      item.issue_date <= endDate &&
      item.status !== "Annulée" &&
      item.status !== "Brouillon"
    ),
    [invoices, startDate, endDate]
  );

  const filteredExpenses = useMemo(
    () => expenses.filter((item) => item.expense_date >= startDate && item.expense_date <= endDate),
    [expenses, startDate, endDate]
  );

  const totals = useMemo(() => {
    const revenue = filteredPayments.reduce((sum, item) => sum + numberValue(item.amount), 0);
    const expenseTotal = filteredExpenses.reduce((sum, item) => sum + numberValue(item.amount), 0);
    const invoiced = filteredInvoices.reduce((sum, item) => sum + numberValue(item.total_amount), 0);
    return {
      revenue,
      expenses: expenseTotal,
      profit: revenue - expenseTotal,
      invoiced,
      paymentCount: filteredPayments.length,
      expenseCount: filteredExpenses.length,
    };
  }, [filteredPayments, filteredExpenses, filteredInvoices]);

  const monthlyData = useMemo<MonthSummary[]>(() => {
    const start = new Date(`${startDate}T12:00:00`);
    const end = new Date(`${endDate}T12:00:00`);
    const months: MonthSummary[] = [];
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);

    while (cursor <= end && months.length < 24) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
      months.push({
        key,
        label: monthLabel(key),
        revenue: filteredPayments
          .filter((item) => monthKey(item.payment_date) === key)
          .reduce((sum, item) => sum + numberValue(item.amount), 0),
        expenses: filteredExpenses
          .filter((item) => monthKey(item.expense_date) === key)
          .reduce((sum, item) => sum + numberValue(item.amount), 0),
      });
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return months;
  }, [startDate, endDate, filteredPayments, filteredExpenses]);

  const categories = useMemo(() => {
    const grouped = new Map<string, number>();
    filteredExpenses.forEach((item) => {
      const category = item.category?.trim() || "Non classée";
      grouped.set(category, (grouped.get(category) ?? 0) + numberValue(item.amount));
    });
    return [...grouped.entries()]
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [filteredExpenses]);

  const maxMonthly = Math.max(1, ...monthlyData.flatMap((item) => [item.revenue, item.expenses]));
  const maxCategory = Math.max(1, ...categories.map((item) => item.amount));

  function exportReport() {
    const rows: (string | number)[][] = [
      ["Type", "Date", "Libellé", "Catégorie", "Montant (FCFA)"],
      ...filteredPayments.map((item) => ["Revenu", item.payment_date, "Paiement reçu", "", numberValue(item.amount)]),
      ...filteredExpenses.map((item) => ["Dépense", item.expense_date, item.title, item.category, numberValue(item.amount)]),
      [],
      ["Synthèse", "Période", `${startDate} au ${endDate}`, "Revenus encaissés", totals.revenue],
      ["Synthèse", "Période", `${startDate} au ${endDate}`, "Dépenses", totals.expenses],
      ["Synthèse", "Période", `${startDate} au ${endDate}`, "Résultat net estimé", totals.profit],
      ["Synthèse", "Période", `${startDate} au ${endDate}`, "Montant facturé", totals.invoiced],
    ];
    downloadCsv(rows);
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto flex max-w-7xl items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-slate-600 shadow-sm">
          <RefreshCw className="h-5 w-5 animate-spin" />
          Chargement des rapports financiers...
        </div>
      </main>
    );
  }

  if (role !== "admin" && role !== "comptable") {
    return (
      <main className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto max-w-2xl rounded-2xl border border-red-100 bg-white p-8 text-center shadow-sm">
          <AlertCircle className="mx-auto mb-3 h-10 w-10 text-red-500" />
          <h1 className="text-xl font-bold text-slate-900">Accès non autorisé</h1>
          <p className="mt-2 text-sm text-slate-500">Cette rubrique est réservée aux administrateurs et aux comptables.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600">
              <BarChart3 className="h-4 w-4" /> PILOTAGE FINANCIER
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Rapports financiers</h1>
            <p className="mt-1 text-sm text-slate-500">Analyse des revenus encaissés, des dépenses et du résultat de votre organisation.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void loadData()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50">
              <RefreshCw className="h-4 w-4" /> Actualiser
            </button>
            <button onClick={exportReport} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700">
              <Download className="h-4 w-4" /> Exporter CSV
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" /> {error}
          </div>
        )}

        <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end">
          <div className="flex items-center gap-2 pb-1 text-sm font-semibold text-slate-700">
            <CalendarDays className="h-4 w-4 text-indigo-600" /> Période
          </div>
          <label className="flex-1 text-xs font-medium text-slate-500">
            Du
            <input type="date" value={startDate} max={endDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
          </label>
          <label className="flex-1 text-xs font-medium text-slate-500">
            Au
            <input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
          </label>
          <button onClick={() => { const now = new Date(); const from = new Date(now.getFullYear(), now.getMonth(), 1); setStartDate(localDateString(from)); setEndDate(localDateString(now)); }} className="rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100">
            Ce mois
          </button>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Revenus encaissés</span>
              <span className="rounded-xl bg-emerald-50 p-2 text-emerald-600"><ArrowUpRight className="h-5 w-5" /></span>
            </div>
            <p className="mt-4 text-2xl font-bold text-slate-900">{money(totals.revenue)}</p>
            <p className="mt-1 text-xs text-slate-400">{totals.paymentCount} paiement(s) enregistré(s)</p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Dépenses</span>
              <span className="rounded-xl bg-rose-50 p-2 text-rose-600"><ArrowDownRight className="h-5 w-5" /></span>
            </div>
            <p className="mt-4 text-2xl font-bold text-slate-900">{money(totals.expenses)}</p>
            <p className="mt-1 text-xs text-slate-400">{totals.expenseCount} dépense(s) enregistrée(s)</p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Résultat net estimé</span>
              <span className={`rounded-xl p-2 ${totals.profit >= 0 ? "bg-indigo-50 text-indigo-600" : "bg-amber-50 text-amber-600"}`}><TrendingUp className="h-5 w-5" /></span>
            </div>
            <p className={`mt-4 text-2xl font-bold ${totals.profit >= 0 ? "text-slate-900" : "text-rose-600"}`}>{money(totals.profit)}</p>
            <p className="mt-1 text-xs text-slate-400">Encaissements moins dépenses</p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-500">Montant facturé</span>
              <span className="rounded-xl bg-violet-50 p-2 text-violet-600"><FileText className="h-5 w-5" /></span>
            </div>
            <p className="mt-4 text-2xl font-bold text-slate-900">{money(totals.invoiced)}</p>
            <p className="mt-1 text-xs text-slate-400">{filteredInvoices.length} facture(s) sur la période</p>
          </article>
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900">Évolution mensuelle</h2>
                <p className="mt-1 text-xs text-slate-500">Comparaison des encaissements et des dépenses</p>
              </div>
              <div className="flex gap-4 text-xs text-slate-500">
                <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Revenus</span>
                <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-rose-400" /> Dépenses</span>
              </div>
            </div>
            {monthlyData.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-400">Aucune donnée sur cette période.</p>
            ) : (
              <div className="flex h-64 items-end gap-2 overflow-x-auto border-b border-slate-100 pb-2">
                {monthlyData.map((item) => (
                  <div key={item.key} className="flex min-w-12 flex-1 flex-col items-center justify-end gap-2">
                    <div className="flex h-48 w-full items-end justify-center gap-1">
                      <div title={`Revenus : ${money(item.revenue)}`} className="w-3/12 min-w-2 rounded-t-md bg-emerald-500" style={{ height: `${Math.max(item.revenue > 0 ? 3 : 0, (item.revenue / maxMonthly) * 100)}%` }} />
                      <div title={`Dépenses : ${money(item.expenses)}`} className="w-3/12 min-w-2 rounded-t-md bg-rose-400" style={{ height: `${Math.max(item.expenses > 0 ? 3 : 0, (item.expenses / maxMonthly) * 100)}%` }} />
                    </div>
                    <span className="whitespace-nowrap text-[10px] font-medium text-slate-400">{item.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-5">
              <h2 className="font-bold text-slate-900">Dépenses par catégorie</h2>
              <p className="mt-1 text-xs text-slate-500">Répartition des charges sur la période</p>
            </div>
            {categories.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-400">Aucune dépense à afficher.</p>
            ) : (
              <div className="space-y-5">
                {categories.slice(0, 7).map((item) => (
                  <div key={item.name}>
                    <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                      <span className="truncate font-medium text-slate-700">{item.name}</span>
                      <span className="shrink-0 font-semibold text-slate-900">{money(item.amount)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-indigo-500" style={{ width: `${(item.amount / maxCategory) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <Wallet className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-slate-900">Synthèse de la période</h2>
              <p className="text-xs text-slate-500">Détail mensuel des flux financiers</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                  <th className="px-3 py-3 font-semibold">Mois</th>
                  <th className="px-3 py-3 text-right font-semibold">Revenus</th>
                  <th className="px-3 py-3 text-right font-semibold">Dépenses</th>
                  <th className="px-3 py-3 text-right font-semibold">Solde</th>
                </tr>
              </thead>
              <tbody>
                {monthlyData.map((item) => (
                  <tr key={item.key} className="border-b border-slate-50 last:border-0">
                    <td className="px-3 py-3 font-medium text-slate-700">{item.label}</td>
                    <td className="px-3 py-3 text-right font-medium text-emerald-700">{money(item.revenue)}</td>
                    <td className="px-3 py-3 text-right font-medium text-rose-600">{money(item.expenses)}</td>
                    <td className={`px-3 py-3 text-right font-bold ${item.revenue - item.expenses >= 0 ? "text-slate-900" : "text-rose-600"}`}>{money(item.revenue - item.expenses)}</td>
                  </tr>
                ))}
                {monthlyData.length === 0 && (
                  <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-400">Aucune donnée disponible.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
        <p className="text-xs leading-5 text-slate-400">
          Le résultat net affiché est une estimation de gestion : revenus réellement encaissés moins dépenses enregistrées. Il ne remplace pas un résultat comptable certifié et n'intègre pas les charges qui ne sont pas saisies dans Nexora.
        </p>
      </div>
    </main>
  );
}

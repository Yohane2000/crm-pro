"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "../../lib/supabase-browser";

type Payment = {
  id: string;
  user_id: string;
  invoice_id: string;
  amount: number | string;
  payment_date: string;
  payment_method: string | null;
  reference: string | null;
  notes: string | null;
  created_at: string;
};

type Invoice = {
  id: string;
  invoice_number: string;
  title: string | null;
  client_id: string;
};

type Client = {
  id: string;
  name: string | null;
  company: string | null;
};

type PaymentRow = Payment & {
  invoice: Invoice | null;
  client: Client | null;
};

const money = (value: number) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(
    Number.isFinite(value) ? value : 0
  ) + " FCFA";

const formatDate = (value: string | null | undefined) => {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("fr-FR").format(date);
};

const paymentMethodLabel = (method: string | null) =>
  method?.trim() || "Non renseigné";

export default function PaiementsPage() {
  const [supabase] = useState(() => createSupabaseBrowserClient());
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [methodFilter, setMethodFilter] = useState("Tous");
  const [periodFilter, setPeriodFilter] = useState("Tous");
  const [selectedPayment, setSelectedPayment] = useState<PaymentRow | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;
      if (!user) throw new Error("Connecte-toi pour consulter les paiements.");

      const { data: membership, error: membershipError } = await supabase
        .from("organization_members")
        .select("organization_id, role")
        .eq("user_id", user.id)
        .single();

      if (membershipError) throw membershipError;
      if (!membership?.organization_id) {
        throw new Error("Aucune organisation associée à ton compte.");
      }

      setUserRole(membership.role);

      const { data: paymentData, error: paymentError } = await supabase
        .from("payments")
        .select(
          "id,user_id,invoice_id,amount,payment_date,payment_method,reference,notes,created_at"
        )
        .order("payment_date", { ascending: false });

      if (paymentError) throw paymentError;

      const payments = (paymentData ?? []) as Payment[];
      const invoiceIds = [...new Set(payments.map((item) => item.invoice_id).filter(Boolean))];

      let invoiceMap: Record<string, Invoice> = {};
      let clientMap: Record<string, Client> = {};

      if (invoiceIds.length > 0) {
        const { data: invoiceData, error: invoiceError } = await supabase
          .from("invoices")
          .select("id,invoice_number,title,client_id")
          .in("id", invoiceIds);

        if (invoiceError) throw invoiceError;

        const invoices = (invoiceData ?? []) as Invoice[];
        invoiceMap = Object.fromEntries(invoices.map((invoice) => [invoice.id, invoice]));

        const clientIds = [...new Set(invoices.map((invoice) => invoice.client_id).filter(Boolean))];

        if (clientIds.length > 0) {
          const { data: clientData, error: clientError } = await supabase
            .from("clients")
            .select("id,name,company")
            .in("id", clientIds);

          if (clientError) throw clientError;
          clientMap = Object.fromEntries(
            ((clientData ?? []) as Client[]).map((client) => [client.id, client])
          );
        }
      }

      const mapped: PaymentRow[] = payments.map((payment) => {
        const invoice = invoiceMap[payment.invoice_id] ?? null;
        return {
          ...payment,
          invoice,
          client: invoice ? clientMap[invoice.client_id] ?? null : null,
        };
      });

      setRows(mapped);
    } catch (err) {
      console.error("Chargement des paiements :", err);
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger les paiements. Vérifie Supabase et les règles RLS."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const methods = useMemo(
    () => [...new Set(rows.map((row) => paymentMethodLabel(row.payment_method)))].sort(),
    [rows]
  );

  const filteredRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    return rows.filter((row) => {
      const invoiceNumber = row.invoice?.invoice_number ?? "";
      const invoiceTitle = row.invoice?.title ?? "";
      const clientName = row.client?.company?.trim() || row.client?.name || "";
      const searchable = [
        invoiceNumber,
        invoiceTitle,
        clientName,
        row.reference ?? "",
        row.payment_method ?? "",
        row.notes ?? "",
      ].join(" ").toLowerCase();

      if (normalizedSearch && !searchable.includes(normalizedSearch)) return false;
      if (
        methodFilter !== "Tous" &&
        paymentMethodLabel(row.payment_method) !== methodFilter
      ) return false;

      const date = new Date(`${row.payment_date.slice(0, 10)}T12:00:00`);
      if (periodFilter === "Ce mois" && date < startOfMonth) return false;
      if (periodFilter === "Cette année" && date < startOfYear) return false;
      return true;
    });
  }, [rows, search, methodFilter, periodFilter]);

  const totalReceived = useMemo(
    () => rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
    [rows]
  );

  const currentMonthTotal = useMemo(() => {
    const now = new Date();
    return rows.reduce((sum, row) => {
      const date = new Date(`${row.payment_date.slice(0, 10)}T12:00:00`);
      return date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth()
        ? sum + (Number(row.amount) || 0)
        : sum;
    }, 0);
  }, [rows]);

  const averagePayment = rows.length ? totalReceived / rows.length : 0;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-600">
              Gestion financière
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Paiements</h1>
            <p className="mt-1 text-sm text-slate-500">
              Consulte et suis les encaissements de ton organisation.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
            >
              ↻ Actualiser
            </button>
            {userRole !== "comptable" && (
              <Link
                href="/revenus"
                className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700"
              >
                + Enregistrer un paiement
              </Link>
            )}
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <p className="font-semibold">Erreur de chargement</p>
            <p className="mt-1">{error}</p>
            <button
              type="button"
              onClick={() => void loadData()}
              className="mt-3 font-semibold underline"
            >
              Réessayer
            </button>
          </div>
        )}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[
            {
              label: "Total encaissé",
              value: money(totalReceived),
              detail: `${rows.length} paiement(s) enregistré(s)`,
              icon: "↗",
            },
            {
              label: "Encaissé ce mois",
              value: money(currentMonthTotal),
              detail: "Depuis le début du mois",
              icon: "◷",
            },
            {
              label: "Paiement moyen",
              value: money(averagePayment),
              detail: "Montant moyen par opération",
              icon: "◈",
            },
          ].map((card) => (
            <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-500">{card.label}</p>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-lg text-violet-700">
                  {card.icon}
                </span>
              </div>
              <p className="mt-4 text-2xl font-extrabold tracking-tight">{card.value}</p>
              <p className="mt-1 text-xs text-slate-400">{card.detail}</p>
            </div>
          ))}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-lg font-bold">Historique des paiements</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {filteredRows.length} résultat(s) sur {rows.length}
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Rechercher facture, client, référence..."
                  className="min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-100 sm:col-span-3 lg:col-span-1"
                />
                <select
                  value={methodFilter}
                  onChange={(event) => setMethodFilter(event.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-400"
                >
                  <option value="Tous">Tous les modes</option>
                  {methods.map((method) => <option key={method} value={method}>{method}</option>)}
                </select>
                <select
                  value={periodFilter}
                  onChange={(event) => setPeriodFilter(event.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-400"
                >
                  <option value="Tous">Toutes les périodes</option>
                  <option value="Ce mois">Ce mois</option>
                  <option value="Cette année">Cette année</option>
                </select>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Chargement des paiements...
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="p-12 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl">
                ◈
              </div>
              <h3 className="mt-4 font-bold">Aucun paiement trouvé</h3>
              <p className="mt-1 text-sm text-slate-500">
                {rows.length === 0
                  ? "Les paiements enregistrés apparaîtront ici."
                  : "Modifie les filtres ou la recherche pour afficher des résultats."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-4 font-semibold">Date</th>
                    <th className="px-5 py-4 font-semibold">Référence facture</th>
                    <th className="px-5 py-4 font-semibold">Client</th>
                    <th className="px-5 py-4 font-semibold">Mode</th>
                    <th className="px-5 py-4 font-semibold">Référence paiement</th>
                    <th className="px-5 py-4 text-right font-semibold">Montant</th>
                    <th className="px-5 py-4 text-right font-semibold">Détails</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((row) => (
                    <tr key={row.id} className="transition hover:bg-slate-50">
                      <td className="whitespace-nowrap px-5 py-4 text-slate-600">
                        {formatDate(row.payment_date)}
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-800">
                          {row.invoice?.invoice_number || "Facture indisponible"}
                        </p>
                        <p className="mt-0.5 max-w-[190px] truncate text-xs text-slate-400">
                          {row.invoice?.title || "—"}
                        </p>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {row.client?.company?.trim() || row.client?.name || "—"}
                      </td>
                      <td className="px-5 py-4">
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                          {paymentMethodLabel(row.payment_method)}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-slate-500">
                        {row.reference || "—"}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-right font-bold text-emerald-700">
                        {money(Number(row.amount) || 0)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedPayment(row)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:text-violet-700"
                        >
                          Consulter
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <p className="text-xs text-slate-400">
          Consultation en lecture seule sur cette première version. Les droits de création et de modification restent gérés par les règles RLS Supabase.
        </p>
      </div>

      {selectedPayment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedPayment(null);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-violet-600">
                  Détail du paiement
                </p>
                <h2 className="mt-2 text-xl font-extrabold">
                  {money(Number(selectedPayment.amount) || 0)}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPayment(null)}
                className="rounded-lg px-3 py-1 text-xl text-slate-400 hover:bg-slate-100"
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-slate-400">Date</p>
                <p className="mt-1 font-semibold">{formatDate(selectedPayment.payment_date)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Mode de paiement</p>
                <p className="mt-1 font-semibold">{paymentMethodLabel(selectedPayment.payment_method)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Facture</p>
                <p className="mt-1 font-semibold">{selectedPayment.invoice?.invoice_number || "—"}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Client</p>
                <p className="mt-1 font-semibold">
                  {selectedPayment.client?.company?.trim() || selectedPayment.client?.name || "—"}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-slate-400">Référence</p>
                <p className="mt-1 font-semibold">{selectedPayment.reference || "—"}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-slate-400">Notes</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">
                  {selectedPayment.notes || "Aucune note."}
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedPayment(null)}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

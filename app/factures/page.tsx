"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "../../lib/supabase-browser";

type InvoiceStatus =
  | "Brouillon"
  | "Envoyée"
  | "Partiellement payée"
  | "Payée"
  | "En retard"
  | "Annulée";

type Client = {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  telephone?: string | null;
  adresse?: string | null;
};

type InvoiceItem = {
  id: string;
  invoice_id: string;
  description: string;
  quantity: number | string;
  unit_price: number | string;
  total: number | string;
};

type Payment = {
  id: string;
  invoice_id: string;
  amount: number | string;
  payment_date: string;
  payment_method: string;
  reference: string | null;
};

type Invoice = {
  id: string;
  user_id: string;
  client_id: string;
  invoice_number: string;
  title: string;
  description: string | null;
  issue_date: string;
  due_date: string | null;
  total_amount: number | string;
  status: InvoiceStatus;
  notes: string | null;
  created_at: string;
  clients?: Client | Client[] | null;
  payments?: { amount: number | string }[];
};

const statuses: InvoiceStatus[] = [
  "Brouillon",
  "Envoyée",
  "Partiellement payée",
  "Payée",
  "En retard",
  "Annulée",
];

const money = (value: number) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(
    Number.isFinite(value) ? value : 0
  ) + " FCFA";

const getClient = (invoice: Invoice): Client | null =>
  Array.isArray(invoice.clients)
    ? invoice.clients[0] ?? null
    : invoice.clients ?? null;

const clientName = (invoice: Invoice) => {
  const client = getClient(invoice);
  return client?.company?.trim() || client?.name || "Client";
};

const paid = (invoice: Invoice) =>
  (invoice.payments ?? []).reduce(
    (sum, payment) => sum + (Number(payment.amount) || 0),
    0
  );

const statusClass = (status: InvoiceStatus) => {
  switch (status) {
    case "Payée":
      return "bg-emerald-50 text-emerald-700";
    case "Partiellement payée":
      return "bg-blue-50 text-blue-700";
    case "En retard":
      return "bg-red-50 text-red-700";
    case "Annulée":
      return "bg-slate-100 text-slate-500";
    case "Brouillon":
      return "bg-orange-50 text-orange-700";
    default:
      return "bg-violet-50 text-violet-700";
  }
};

const formatDate = (value: string | null) => {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("fr-FR").format(date);
};

export default function FacturesPage() {
  const [supabase] = useState(() => createSupabaseBrowserClient());
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [itemsByInvoice, setItemsByInvoice] = useState<
    Record<string, InvoiceItem[]>
  >({});
  const [payments, setPayments] = useState<Payment[]>([]);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("Tous");
  const [detailInvoice, setDetailInvoice] = useState<Invoice | null>(null);
  const [downloading, setDownloading] = useState(false);

  const canManageFinancials =
    userRole === "admin" || userRole === "commercial";

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;
      if (!user) throw new Error("Connecte-toi pour consulter les factures.");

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

      const [invoiceResult, itemResult, paymentResult] = await Promise.all([
        supabase
          .from("invoices")
          .select(
            "id,user_id,client_id,invoice_number,title,description,issue_date,due_date,total_amount,status,notes,created_at,clients(id,name,company,email),payments(amount)"
          )
          .order("created_at", { ascending: false }),
        supabase
          .from("invoice_items")
          .select("id,invoice_id,description,quantity,unit_price,total")
          .order("created_at", { ascending: true }),
        supabase
          .from("payments")
          .select("id,invoice_id,amount,payment_date,payment_method,reference")
          .order("payment_date", { ascending: false }),
      ]);

      if (invoiceResult.error) throw invoiceResult.error;
      if (itemResult.error) throw itemResult.error;
      if (paymentResult.error) throw paymentResult.error;

      setInvoices((invoiceResult.data ?? []) as unknown as Invoice[]);
      setPayments((paymentResult.data ?? []) as Payment[]);

      const grouped: Record<string, InvoiceItem[]> = {};
      (itemResult.data ?? []).forEach((item) => {
        const row = item as InvoiceItem;
        (grouped[row.invoice_id] ??= []).push(row);
      });
      setItemsByInvoice(grouped);
    } catch (err) {
      console.error("Chargement des factures :", err);
      const supabaseError = err as { message?: string; details?: string; hint?: string; code?: string };
      setError(
        err instanceof Error
          ? err.message
          : [supabaseError?.message, supabaseError?.details, supabaseError?.hint, supabaseError?.code]
              .filter(Boolean)
              .join(" — ") || "Impossible de charger les factures. Vérifie les accès Supabase."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredInvoices = useMemo(() => {
    const query = search.trim().toLowerCase();

    return invoices.filter((invoice) => {
      const searchable = [
        invoice.invoice_number,
        invoice.title,
        clientName(invoice),
        getClient(invoice)?.email ?? "",
      ]
        .join(" ")
        .toLowerCase();

      return (
        searchable.includes(query) &&
        (statusFilter === "Tous" || invoice.status === statusFilter)
      );
    });
  }, [invoices, search, statusFilter]);

  const summary = useMemo(() => {
    const active = invoices.filter(
      (invoice) =>
        invoice.status !== "Annulée" && invoice.status !== "Brouillon"
    );

    return {
      count: invoices.length,
      paid: active.filter((invoice) => invoice.status === "Payée").length,
      pending: active.filter(
        (invoice) =>
          invoice.status === "Envoyée" ||
          invoice.status === "Partiellement payée"
      ).length,
      overdue: active.filter((invoice) => invoice.status === "En retard").length,
      total: active.reduce(
        (sum, invoice) => sum + (Number(invoice.total_amount) || 0),
        0
      ),
    };
  }, [invoices]);

  async function downloadInvoicePdf(invoice: Invoice) {
    setDownloading(true);
    setError("");

    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ unit: "mm", format: "a4" });
      const client = getClient(invoice);
      const items = itemsByInvoice[invoice.id] ?? [];
      const invoicePayments = payments
        .filter((payment) => payment.invoice_id === invoice.id)
        .sort((a, b) => a.payment_date.localeCompare(b.payment_date));

      const total = Number(invoice.total_amount) || 0;
      const received = paid(invoice);
      const balance = Math.max(0, total - received);
      const pageWidth = pdf.internal.pageSize.getWidth();
      const margin = 18;
      let y = 20;

      pdf.setFillColor(91, 33, 182);
      pdf.roundedRect(margin, y, 12, 12, 2, 2, "F");
      pdf.setTextColor(255, 255, 255);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(13);
      pdf.text("N", margin + 3.7, y + 8.2);

      pdf.setTextColor(30, 41, 59);
      pdf.setFontSize(20);
      pdf.text("NEXORA", margin + 16, y + 8);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.setTextColor(100, 116, 139);
      pdf.text("CRM · Gestion des factures", margin + 16, y + 13);

      pdf.setTextColor(91, 33, 182);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(22);
      pdf.text("FACTURE", pageWidth - margin, y + 7, { align: "right" });
      pdf.setTextColor(51, 65, 85);
      pdf.setFontSize(10);
      pdf.text(invoice.invoice_number, pageWidth - margin, y + 14, {
        align: "right",
      });

      y = 48;
      pdf.setDrawColor(226, 232, 240);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 12;

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.setTextColor(100, 116, 139);
      pdf.text("FACTURÉ À", margin, y);
      pdf.text("DATES", pageWidth / 2 + 5, y);
      y += 7;

      pdf.setFontSize(11);
      pdf.setTextColor(30, 41, 59);
      pdf.text(client?.name || clientName(invoice), margin, y);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.setTextColor(71, 85, 105);
      let clientY = y + 6;

      if (client?.company) {
        pdf.text(client.company, margin, clientY);
        clientY += 5;
      }
      if (client?.email) {
        pdf.text(client.email, margin, clientY);
        clientY += 5;
      }
      if (client?.telephone) {
        pdf.text(client.telephone, margin, clientY);
        clientY += 5;
      }

      pdf.text(`Émission : ${formatDate(invoice.issue_date)}`, pageWidth / 2 + 5, y);
      pdf.text(
        `Échéance : ${formatDate(invoice.due_date)}`,
        pageWidth / 2 + 5,
        y + 6
      );
      pdf.text(`Statut : ${invoice.status}`, pageWidth / 2 + 5, y + 12);

      y = Math.max(clientY + 8, 91);

      pdf.setFillColor(248, 250, 252);
      pdf.roundedRect(margin, y, pageWidth - margin * 2, 12, 2, 2, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(9);
      pdf.setTextColor(71, 85, 105);
      pdf.text("PRESTATION", margin + 4, y + 7.5);
      pdf.text("QTÉ", pageWidth - margin - 66, y + 7.5, { align: "right" });
      pdf.text("PRIX UNIT.", pageWidth - margin - 34, y + 7.5, {
        align: "right",
      });
      pdf.text("TOTAL", pageWidth - margin - 4, y + 7.5, { align: "right" });
      y += 19;

      const rows = items.length
        ? items
        : [
            {
              description: invoice.title,
              quantity: 1,
              unit_price: total,
              total,
            } as InvoiceItem,
          ];

      for (const item of rows) {
        const lines = pdf.splitTextToSize(
          item.description || "",
          pageWidth - margin * 2 - 90
        );
        const rowHeight = Math.max(7, lines.length * 5) + 2;

        if (y + rowHeight > 270) {
          pdf.addPage();
          y = 20;
        }

        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.setTextColor(30, 41, 59);
        pdf.text(lines, margin + 4, y);
        pdf.text(String(Number(item.quantity)), pageWidth - margin - 66, y, {
          align: "right",
        });
        pdf.text(money(Number(item.unit_price)), pageWidth - margin - 34, y, {
          align: "right",
        });
        pdf.text(money(Number(item.total)), pageWidth - margin - 4, y, {
          align: "right",
        });
        y += rowHeight;
      }

      if (invoice.description) {
        y += 4;
        pdf.setFontSize(9);
        pdf.setTextColor(100, 116, 139);
        const descriptionLines = pdf.splitTextToSize(
          invoice.description,
          pageWidth - margin * 2
        );
        if (y + descriptionLines.length * 5 > 270) {
          pdf.addPage();
          y = 20;
        }
        pdf.text(descriptionLines, margin + 4, y);
        y += descriptionLines.length * 5 + 5;
      }

      if (y > 235) {
        pdf.addPage();
        y = 20;
      }

      pdf.setDrawColor(226, 232, 240);
      pdf.line(margin, y, pageWidth - margin, y);
      y += 10;

      const summaryX = pageWidth - margin - 75;
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.setTextColor(30, 41, 59);
      pdf.text("Total facture", summaryX, y);
      pdf.text(money(total), pageWidth - margin, y, { align: "right" });
      y += 7;

      pdf.setFont("helvetica", "normal");
      pdf.setTextColor(5, 150, 105);
      pdf.text("Total encaissé", summaryX, y);
      pdf.text(money(received), pageWidth - margin, y, { align: "right" });
      y += 7;

      pdf.setFont("helvetica", "bold");
      pdf.setTextColor(30, 41, 59);
      pdf.text("Solde restant", summaryX, y);
      pdf.setTextColor(balance > 0 ? 194 : 5, balance > 0 ? 65 : 150, balance > 0 ? 12 : 105);
      pdf.text(money(balance), pageWidth - margin, y, { align: "right" });
      y += 13;

      if (invoicePayments.length) {
        if (y > 250) {
          pdf.addPage();
          y = 20;
        }
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(10);
        pdf.setTextColor(30, 41, 59);
        pdf.text("Historique des paiements", margin, y);
        y += 7;

        invoicePayments.forEach((payment) => {
          if (y > 275) {
            pdf.addPage();
            y = 20;
          }
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(9);
          pdf.setTextColor(71, 85, 105);
          pdf.text(
            `${formatDate(payment.payment_date)} · ${payment.payment_method}`,
            margin,
            y
          );
          pdf.setTextColor(5, 150, 105);
          pdf.text(money(Number(payment.amount)), pageWidth - margin, y, {
            align: "right",
          });
          y += 6;
        });
      }

      if (invoice.notes) {
        if (y > 260) {
          pdf.addPage();
          y = 20;
        }
        y += 5;
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(9);
        pdf.setTextColor(71, 85, 105);
        pdf.text("Notes", margin, y);
        y += 5;
        pdf.setFont("helvetica", "normal");
        const noteLines = pdf.splitTextToSize(
          invoice.notes,
          pageWidth - margin * 2
        );
        pdf.text(noteLines, margin, y);
      }

      pdf.setFontSize(8);
      pdf.setTextColor(148, 163, 184);
      pdf.text("Document généré par Nexora CRM", pageWidth / 2, 287, {
        align: "center",
      });

      pdf.save(
        `${invoice.invoice_number.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`
      );
    } catch (err) {
      console.error("Génération PDF :", err);
      setError(
        "Impossible de générer le PDF. Vérifie que le package jspdf est installé."
      );
    } finally {
      setDownloading(false);
    }
  }

  return (
    <main className="mx-auto max-w-[1600px] p-5 md:p-8 lg:p-9">
      <header className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex rounded-full bg-violet-50 px-3 py-1.5 text-[10px] font-bold tracking-wider text-violet-700">
            NEXORA · FINANCES
          </span>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 md:text-4xl">
            Factures
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Consulte, recherche et télécharge les factures de ton organisation.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void loadData()}
            disabled={loading}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600 hover:border-violet-300 disabled:opacity-50"
          >
            {loading ? "Actualisation..." : "↻ Actualiser"}
          </button>
          {canManageFinancials && (
            <Link
              href="/revenus"
              className="rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-200 hover:bg-violet-700"
            >
              + Créer une facture
            </Link>
          )}
        </div>
      </header>

      <nav className="mb-7 flex flex-wrap gap-2" aria-label="Navigation rapide">
        <Link
          href="/"
          className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:border-violet-300"
        >
          Tableau de bord →
        </Link>
        <Link
          href="/revenus"
          className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:border-violet-300"
        >
          Revenus →
        </Link>
      </nav>

      {!loading && userRole === "comptable" && (
        <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
          Mode consultation : tu peux rechercher, consulter et télécharger les
          factures. Aucune création, modification ou suppression n&apos;est
          disponible depuis cette page.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            onClick={() => void loadData()}
            className="font-semibold underline"
          >
            Réessayer
          </button>
        </div>
      )}

      <section className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Total des factures",
            value: summary.count.toString(),
            note: "Toutes les factures visibles",
          },
          {
            label: "Factures payées",
            value: summary.paid.toString(),
            note: "Entièrement réglées",
          },
          {
            label: "En attente",
            value: summary.pending.toString(),
            note: "Envoyées ou partiellement payées",
          },
          {
            label: "En retard",
            value: summary.overdue.toString(),
            note: "Factures signalées en retard",
          },
        ].map((card) => (
          <article
            key={card.label}
            className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"
          >
            <p className="text-xs font-medium text-slate-500">{card.label}</p>
            <p className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">
              {loading ? "…" : card.value}
            </p>
            <p className="mt-3 text-xs text-slate-400">{card.note}</p>
          </article>
        ))}
      </section>

      <section className="mb-7 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
        <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-bold text-slate-900">Toutes les factures</h2>
            <p className="mt-1 text-xs text-slate-400">
              {loading
                ? "Chargement..."
                : `${filteredInvoices.length} facture(s) affichée(s)`}
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Numéro, client, objet..."
              aria-label="Rechercher une facture"
              className="min-w-0 rounded-lg border border-slate-200 px-3 py-2.5 text-xs outline-none focus:border-violet-400 sm:w-64"
            />
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filtrer par statut"
              className="rounded-lg border border-slate-200 px-3 py-2.5 text-xs outline-none focus:border-violet-400"
            >
              {["Tous", ...statuses].map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[950px] text-left">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-4">Facture</th>
                <th className="px-4 py-4">Client</th>
                <th className="px-4 py-4">Date d&apos;émission</th>
                <th className="px-4 py-4">Échéance</th>
                <th className="px-4 py-4">Montant</th>
                <th className="px-4 py-4">Encaissé</th>
                <th className="px-4 py-4">Solde</th>
                <th className="px-4 py-4">Statut</th>
                <th className="px-4 py-4">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-12 text-center text-sm text-slate-400"
                  >
                    Chargement des factures...
                  </td>
                </tr>
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-12 text-center text-sm text-slate-400"
                  >
                    Aucune facture ne correspond à ta recherche.
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((invoice) => {
                  const received = paid(invoice);
                  const total = Number(invoice.total_amount) || 0;
                  const balance = Math.max(0, total - received);

                  return (
                    <tr
                      key={invoice.id}
                      className="border-t border-slate-100 hover:bg-violet-50/30"
                    >
                      <td className="px-4 py-4">
                        <p className="text-xs font-bold text-slate-800">
                          {invoice.invoice_number}
                        </p>
                        <p className="mt-1 max-w-48 truncate text-[11px] text-slate-500">
                          {invoice.title}
                        </p>
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-600">
                        {clientName(invoice)}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-500">
                        {formatDate(invoice.issue_date)}
                      </td>
                      <td className="px-4 py-4 text-xs text-slate-500">
                        {formatDate(invoice.due_date)}
                      </td>
                      <td className="px-4 py-4 text-xs font-semibold text-slate-700">
                        {money(total)}
                      </td>
                      <td className="px-4 py-4 text-xs font-semibold text-emerald-700">
                        {money(received)}
                      </td>
                      <td className="px-4 py-4 text-xs font-semibold text-orange-700">
                        {money(balance)}
                      </td>
                      <td className="px-4 py-4">
                        <span
                          className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1.5 text-[10px] font-semibold ${statusClass(
                            invoice.status
                          )}`}
                        >
                          {invoice.status}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex gap-2">
                          <button
                            onClick={() => setDetailInvoice(invoice)}
                            className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10px] font-semibold text-slate-700 hover:border-violet-300"
                          >
                            Détails
                          </button>
                          <button
                            onClick={() => void downloadInvoicePdf(invoice)}
                            disabled={downloading}
                            className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10px] font-semibold text-slate-700 hover:border-violet-300 disabled:opacity-50"
                          >
                            {downloading ? "PDF..." : "↓ PDF"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {detailInvoice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDetailInvoice(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="invoice-detail-title"
            className="my-auto max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-violet-600">
                  Détail de la facture
                </p>
                <h2
                  id="invoice-detail-title"
                  className="mt-2 text-xl font-extrabold text-slate-900"
                >
                  {detailInvoice.invoice_number}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {clientName(detailInvoice)} · {detailInvoice.title}
                </p>
              </div>
              <button
                onClick={() => setDetailInvoice(null)}
                aria-label="Fermer"
                className="text-2xl text-slate-400"
              >
                ×
              </button>
            </div>

            <div className="mt-5 grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs text-slate-400">Client</p>
                <p className="mt-1 font-semibold text-slate-800">
                  {getClient(detailInvoice)?.name || clientName(detailInvoice)}
                </p>
                {getClient(detailInvoice)?.email && (
                  <p className="mt-1 text-xs text-slate-500">
                    {getClient(detailInvoice)?.email}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-slate-400">Dates</p>
                <p className="mt-1 text-slate-700">
                  Émission : {formatDate(detailInvoice.issue_date)}
                </p>
                <p className="mt-1 text-slate-700">
                  Échéance : {formatDate(detailInvoice.due_date)}
                </p>
              </div>
            </div>

            <div className="mt-5 overflow-x-auto rounded-xl border border-slate-100">
              <table className="w-full min-w-[500px] text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="p-3">Désignation</th>
                    <th className="p-3">Qté</th>
                    <th className="p-3">Prix unitaire</th>
                    <th className="p-3">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(itemsByInvoice[detailInvoice.id] ?? []).map((item) => (
                    <tr key={item.id} className="border-t border-slate-100">
                      <td className="p-3">{item.description}</td>
                      <td className="p-3">{Number(item.quantity)}</td>
                      <td className="p-3">{money(Number(item.unit_price))}</td>
                      <td className="p-3 font-semibold">
                        {money(Number(item.total))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!(itemsByInvoice[detailInvoice.id] ?? []).length && (
                <p className="p-4 text-sm text-slate-500">
                  Aucune ligne détaillée enregistrée pour cette facture.
                </p>
              )}
            </div>

            <div className="mt-5 rounded-xl bg-slate-50 p-4">
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Total facture</span>
                <strong>{money(Number(detailInvoice.total_amount))}</strong>
              </div>
              <div className="mt-2 flex justify-between text-sm">
                <span className="text-slate-500">Déjà encaissé</span>
                <strong className="text-emerald-700">
                  {money(paid(detailInvoice))}
                </strong>
              </div>
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-sm">
                <span className="text-slate-500">Solde restant</span>
                <strong>
                  {money(
                    Math.max(
                      0,
                      Number(detailInvoice.total_amount) - paid(detailInvoice)
                    )
                  )}
                </strong>
              </div>
              <div className="mt-3 flex justify-between text-sm">
                <span className="text-slate-500">Statut</span>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(
                    detailInvoice.status
                  )}`}
                >
                  {detailInvoice.status}
                </span>
              </div>
            </div>

            {!!detailInvoice.description && (
              <p className="mt-4 text-sm text-slate-600">
                {detailInvoice.description}
              </p>
            )}
            {!!detailInvoice.notes && (
              <p className="mt-3 whitespace-pre-line text-xs text-slate-500">
                {detailInvoice.notes}
              </p>
            )}

            <div className="mt-5 flex flex-col-reverse justify-end gap-3 sm:flex-row">
              <button
                onClick={() => setDetailInvoice(null)}
                className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600"
              >
                Fermer
              </button>
              <button
                onClick={() => void downloadInvoicePdf(detailInvoice)}
                disabled={downloading}
                className="rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                {downloading ? "Génération..." : "Télécharger le PDF"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

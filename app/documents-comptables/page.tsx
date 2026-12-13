"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArrowDownToLine,
  CalendarDays,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Search,
  Wallet,
} from "lucide-react";
import { createSupabaseBrowserClient } from "../../lib/supabase-browser";

type Client = { id: string; name: string; company: string | null; email: string | null };
type Invoice = {
  id: string; invoice_number: string; title: string; issue_date: string;
  due_date: string | null; total_amount: number | string; status: string;
  notes: string | null; client_id: string;
  clients?: Client | Client[] | null;
  payments?: { amount: number | string }[];
};
type InvoiceItem = {
  id: string; invoice_id: string; description: string;
  quantity: number | string; unit_price: number | string; total: number | string;
};
type Payment = {
  id: string; invoice_id: string; amount: number | string; payment_date: string;
  payment_method: string | null; reference: string | null; notes: string | null;
  invoices?: { invoice_number: string; title: string } | null;
};
type Expense = {
  id: string; title: string; category: string; amount: number | string;
  expense_date: string; payment_method: string | null; description: string | null;
  receipt_url: string | null;
};

const money = (value: number) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value || 0) + " FCFA";
const dateLabel = (value: string) =>
  value ? new Intl.DateTimeFormat("fr-FR").format(new Date(`${value}T12:00:00`)) : "—";
const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;

function getClient(invoice: Invoice) {
  return Array.isArray(invoice.clients) ? invoice.clients[0] : invoice.clients;
}
function clientLabel(invoice: Invoice) {
  const client = getClient(invoice);
  return client?.company?.trim() || client?.name || "Client";
}
function paidAmount(invoice: Invoice) {
  return (invoice.payments ?? []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
}
function downloadCsv(filename: string, rows: unknown[][]) {
  const content = "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  URL.revokeObjectURL(url);
}
function statusStyle(status: string) {
  if (status === "Payée") return "bg-emerald-50 text-emerald-700";
  if (status === "Partiellement payée") return "bg-blue-50 text-blue-700";
  if (status === "En retard") return "bg-red-50 text-red-700";
  if (status === "Annulée") return "bg-slate-100 text-slate-500";
  return "bg-violet-50 text-violet-700";
}

export default function DocumentsComptablesPage() {
  const [supabase] = useState(() => createSupabaseBrowserClient());
  const [role, setRole] = useState<string | null>(null);
  const [organizationId, setOrganizationId] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<"factures" | "paiements" | "depenses">("factures");

  const loadData = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Connecte-toi pour consulter les documents comptables.");

      const { data: membership, error: membershipError } = await supabase
        .from("organization_members").select("organization_id,role")
        .eq("user_id", user.id).single();
      if (membershipError) throw membershipError;
      if (!membership?.organization_id) throw new Error("Aucune organisation associée à ton compte.");
      setRole(membership.role);
      setOrganizationId(membership.organization_id);

      if (!["admin", "comptable"].includes(membership.role)) {
        setInvoices([]); setItems([]); setPayments([]); setExpenses([]);
        return;
      }

      const [invoiceResult, itemResult, paymentResult, expenseResult] = await Promise.all([
        supabase.from("invoices")
          .select("id,invoice_number,title,issue_date,due_date,total_amount,status,notes,client_id,clients(id,name,company,email),payments(amount)")
          .order("issue_date", { ascending: false }),
        supabase.from("invoice_items")
          .select("id,invoice_id,description,quantity,unit_price,total")
          .order("created_at", { ascending: true }),
        supabase.from("payments")
          .select("id,invoice_id,amount,payment_date,payment_method,reference,notes,invoices(invoice_number,title)")
          .order("payment_date", { ascending: false }),
        supabase.from("expenses")
          .select("id,title,category,amount,expense_date,payment_method,description,receipt_url")
          .eq("organization_id", membership.organization_id)
          .order("expense_date", { ascending: false }),
      ]);
      if (invoiceResult.error) throw invoiceResult.error;
      if (itemResult.error) throw itemResult.error;
      if (paymentResult.error) throw paymentResult.error;
      if (expenseResult.error) throw expenseResult.error;

      setInvoices((invoiceResult.data ?? []) as unknown as Invoice[]);
      setItems((itemResult.data ?? []) as InvoiceItem[]);
      setPayments((paymentResult.data ?? []) as unknown as Payment[]);
      setExpenses((expenseResult.data ?? []) as Expense[]);
    } catch (err) {
      console.error("Documents comptables :", err);
      setError(err instanceof Error ? err.message : "Impossible de charger les documents comptables.");
    } finally { setLoading(false); }
  }, [supabase]);

  useEffect(() => { void loadData(); }, [loadData]);

  const filteredInvoices = useMemo(() => invoices.filter((invoice) => {
    const client = clientLabel(invoice).toLowerCase();
    const text = `${invoice.invoice_number} ${invoice.title} ${client} ${invoice.status}`.toLowerCase();
    return text.includes(query.trim().toLowerCase());
  }), [invoices, query]);

  const filteredPayments = useMemo(() => payments.filter((payment) => {
    const text = `${payment.invoices?.invoice_number ?? ""} ${payment.invoices?.title ?? ""} ${payment.payment_method ?? ""} ${payment.reference ?? ""}`.toLowerCase();
    return text.includes(query.trim().toLowerCase());
  }), [payments, query]);

  const filteredExpenses = useMemo(() => expenses.filter((expense) => {
    const text = `${expense.title} ${expense.category} ${expense.payment_method ?? ""} ${expense.description ?? ""}`.toLowerCase();
    return text.includes(query.trim().toLowerCase());
  }), [expenses, query]);

  const totals = useMemo(() => ({
    invoices: invoices.length,
    payments: payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
    expenses: expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
  }), [invoices, payments, expenses]);

  async function downloadInvoicePdf(invoice: Invoice) {
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ unit: "mm", format: "a4" });
      const client = getClient(invoice);
      const invoiceItems = items.filter((item) => item.invoice_id === invoice.id);
      const invoicePayments = payments.filter((payment) => payment.invoice_id === invoice.id)
        .sort((a, b) => a.payment_date.localeCompare(b.payment_date));
      const total = Number(invoice.total_amount) || 0;
      const received = paidAmount(invoice);
      const pageWidth = pdf.internal.pageSize.getWidth();
      const margin = 18;
      let y = 20;

      pdf.setFillColor(91, 33, 182); pdf.roundedRect(margin, y, 12, 12, 2, 2, "F");
      pdf.setTextColor(255, 255, 255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(13);
      pdf.text("N", margin + 3.7, y + 8.2);
      pdf.setTextColor(30, 41, 59); pdf.setFontSize(20); pdf.text("NEXORA", margin + 16, y + 8);
      pdf.setFontSize(9); pdf.setFont("helvetica", "normal"); pdf.setTextColor(100, 116, 139);
      pdf.text("CRM · Gestion des factures", margin + 16, y + 13);
      pdf.setTextColor(91, 33, 182); pdf.setFont("helvetica", "bold"); pdf.setFontSize(22);
      pdf.text("FACTURE", pageWidth - margin, y + 7, { align: "right" });
      pdf.setTextColor(51, 65, 85); pdf.setFontSize(10);
      pdf.text(invoice.invoice_number, pageWidth - margin, y + 14, { align: "right" });

      y = 48; pdf.setDrawColor(226, 232, 240); pdf.line(margin, y, pageWidth - margin, y); y += 12;
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(10); pdf.setTextColor(100, 116, 139);
      pdf.text("FACTURÉ À", margin, y); pdf.text("DATES", pageWidth / 2 + 5, y); y += 7;
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(11); pdf.setTextColor(30, 41, 59);
      pdf.text(client?.name || "Client", margin, y);
      pdf.text(`Émission : ${invoice.issue_date}`, pageWidth / 2 + 5, y); y += 6;
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(10); pdf.setTextColor(71, 85, 105);
      if (client?.company) { pdf.text(client.company, margin, y); y += 5; }
      if (client?.email) { pdf.text(client.email, margin, y); y += 5; }
      pdf.text(`Échéance : ${invoice.due_date || "Non définie"}`, pageWidth / 2 + 5, 61);
      y = Math.max(y + 8, 91);

      pdf.setFillColor(248, 250, 252); pdf.roundedRect(margin, y, pageWidth - margin * 2, 12, 2, 2, "F");
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(9); pdf.setTextColor(71, 85, 105);
      pdf.text("PRESTATION", margin + 4, y + 7.5);
      pdf.text("QTÉ", pageWidth - margin - 66, y + 7.5, { align: "right" });
      pdf.text("PRIX UNIT.", pageWidth - margin - 35, y + 7.5, { align: "right" });
      pdf.text("TOTAL", pageWidth - margin - 4, y + 7.5, { align: "right" }); y += 18;

      pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(51, 65, 85);
      for (const item of invoiceItems) {
        if (y > 255) { pdf.addPage(); y = 20; }
        const description = pdf.splitTextToSize(item.description, 75);
        pdf.text(description, margin + 4, y);
        pdf.text(String(item.quantity), pageWidth - margin - 66, y, { align: "right" });
        pdf.text(money(Number(item.unit_price) || 0), pageWidth - margin - 35, y, { align: "right" });
        pdf.text(money(Number(item.total) || 0), pageWidth - margin - 4, y, { align: "right" });
        y += Math.max(7, description.length * 4.5);
      }

      y += 8;
      if (y > 245) { pdf.addPage(); y = 20; }
      pdf.setDrawColor(226, 232, 240); pdf.line(margin, y, pageWidth - margin, y); y += 9;
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(11); pdf.setTextColor(30, 41, 59);
      pdf.text("TOTAL", pageWidth - margin - 55, y);
      pdf.setTextColor(91, 33, 182); pdf.text(money(total), pageWidth - margin, y, { align: "right" });
      y += 8;
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(71, 85, 105);
      pdf.text(`Déjà réglé : ${money(received)}`, pageWidth - margin, y, { align: "right" }); y += 6;
      pdf.text(`Reste à payer : ${money(Math.max(0, total - received))}`, pageWidth - margin, y, { align: "right" }); y += 12;

      if (invoicePayments.length) {
        if (y > 245) { pdf.addPage(); y = 20; }
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(10); pdf.setTextColor(30, 41, 59);
        pdf.text("Historique des paiements", margin, y); y += 7;
        for (const payment of invoicePayments) {
          if (y > 270) { pdf.addPage(); y = 20; }
          pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(71, 85, 105);
          pdf.text(`${payment.payment_date} · ${payment.payment_method || "Non précisé"}`, margin, y);
          pdf.setTextColor(5, 150, 105); pdf.text(money(Number(payment.amount) || 0), pageWidth - margin, y, { align: "right" }); y += 6;
        }
      }
      if (invoice.notes) {
        if (y > 260) { pdf.addPage(); y = 20; }
        y += 4; pdf.setFont("helvetica", "bold"); pdf.setFontSize(9); pdf.setTextColor(71, 85, 105);
        pdf.text("Notes", margin, y); y += 5; pdf.setFont("helvetica", "normal");
        pdf.text(pdf.splitTextToSize(invoice.notes, pageWidth - margin * 2), margin, y);
      }
      pdf.setFontSize(8); pdf.setTextColor(148, 163, 184);
      pdf.text("Document généré par Nexora CRM", pageWidth / 2, 287, { align: "center" });
      pdf.save(`${invoice.invoice_number.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`);
    } catch (err) {
      console.error("Génération PDF :", err);
      setError("Impossible de générer le PDF. Vérifie que le package jspdf est installé.");
    }
  }

  function exportPayments() {
    downloadCsv("nexora-historique-paiements.csv", [
      ["Date", "Facture", "Objet", "Montant FCFA", "Mode de paiement", "Référence", "Notes"],
      ...filteredPayments.map((p) => [p.payment_date, p.invoices?.invoice_number, p.invoices?.title, p.amount, p.payment_method, p.reference, p.notes]),
    ]);
  }
  function exportExpenses() {
    downloadCsv("nexora-historique-depenses.csv", [
      ["Date", "Dépense", "Catégorie", "Montant FCFA", "Mode de paiement", "Description", "Justificatif"],
      ...filteredExpenses.map((e) => [e.expense_date, e.title, e.category, e.amount, e.payment_method, e.description, e.receipt_url]),
    ]);
  }

  if (loading) return <main className="p-8"><div className="mx-auto max-w-7xl animate-pulse rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">Chargement des documents comptables…</div></main>;
  if (role && !["admin", "comptable"].includes(role)) return <main className="p-8"><div className="mx-auto max-w-3xl rounded-2xl border border-red-100 bg-white p-8"><h1 className="text-xl font-bold text-slate-900">Accès non autorisé</h1><p className="mt-2 text-sm text-slate-500">Cette rubrique est réservée aux administrateurs et aux comptables.</p></div></main>;
  if (error && !role) return <main className="p-8"><div className="mx-auto max-w-3xl rounded-2xl border border-red-100 bg-white p-8"><h1 className="text-xl font-bold text-slate-900">Chargement impossible</h1><p className="mt-2 text-sm text-red-600">{error}</p><button onClick={() => void loadData()} className="mt-4 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white">Réessayer</button></div></main>;

  const tabs = [
    { id: "factures" as const, label: "Factures", count: invoices.length, icon: FileText },
    { id: "paiements" as const, label: "Paiements", count: payments.length, icon: Wallet },
    { id: "depenses" as const, label: "Dépenses", count: expenses.length, icon: FileSpreadsheet },
  ];

  return (
    <main className="mx-auto max-w-[1600px] p-5 md:p-8 lg:p-9">
      <header className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex rounded-full bg-violet-50 px-3 py-1.5 text-[10px] font-bold tracking-wider text-violet-700">NEXORA · ARCHIVES</span>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 md:text-4xl">Documents comptables</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">Retrouve et exporte les documents générés à partir des données de ton organisation dans Nexora CRM.</p>
        </div>
        <button onClick={() => void loadData()} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600 hover:border-violet-300 disabled:opacity-50"><RefreshCw size={16} /> Actualiser</button>
      </header>

      {error && <div className="mb-5 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      <section className="mb-7 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500">Factures archivées</span><FileText className="text-violet-600" size={20} /></div><p className="mt-3 text-2xl font-bold text-slate-900">{totals.invoices}</p><p className="mt-1 text-xs text-slate-400">Documents PDF disponibles</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500">Paiements enregistrés</span><Wallet className="text-emerald-600" size={20} /></div><p className="mt-3 text-2xl font-bold text-slate-900">{money(totals.payments)}</p><p className="mt-1 text-xs text-slate-400">{payments.length} opérations</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500">Dépenses enregistrées</span><Archive className="text-orange-600" size={20} /></div><p className="mt-3 text-2xl font-bold text-slate-900">{money(totals.expenses)}</p><p className="mt-1 text-xs text-slate-400">{expenses.length} opérations</p></div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-4 md:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = section === tab.id;
                return <button key={tab.id} onClick={() => { setSection(tab.id); setQuery(""); }} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${active ? "bg-violet-600 text-white shadow-sm" : "bg-slate-50 text-slate-600 hover:bg-violet-50 hover:text-violet-700"}`}><Icon size={16} />{tab.label}<span className={`rounded-full px-2 py-0.5 text-[10px] ${active ? "bg-white/20" : "bg-slate-200/70"}`}>{tab.count}</span></button>;
              })}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un document…" className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-violet-400 sm:w-64" /></div>
              {section === "paiements" && <button onClick={exportPayments} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:border-violet-300"><ArrowDownToLine size={16} /> Exporter CSV</button>}
              {section === "depenses" && <button onClick={exportExpenses} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:border-violet-300"><ArrowDownToLine size={16} /> Exporter CSV</button>}
            </div>
          </div>
        </div>

        {section === "factures" && <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-4">Document</th><th className="px-5 py-4">Client</th><th className="px-5 py-4">Date</th><th className="px-5 py-4">Montant</th><th className="px-5 py-4">Statut</th><th className="px-5 py-4 text-right">Téléchargement</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredInvoices.map((invoice) => <tr key={invoice.id} className="hover:bg-slate-50/70"><td className="px-5 py-4"><p className="font-semibold text-slate-800">{invoice.invoice_number}</p><p className="mt-1 text-xs text-slate-400">{invoice.title}</p></td><td className="px-5 py-4 text-sm text-slate-600">{clientLabel(invoice)}</td><td className="px-5 py-4 text-sm text-slate-500">{dateLabel(invoice.issue_date)}</td><td className="px-5 py-4 text-sm font-semibold text-slate-800">{money(Number(invoice.total_amount) || 0)}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle(invoice.status)}`}>{invoice.status}</span></td><td className="px-5 py-4 text-right"><button onClick={() => void downloadInvoicePdf(invoice)} className="inline-flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-100"><ArrowDownToLine size={14} /> PDF</button></td></tr>)}</tbody></table>{filteredInvoices.length === 0 && <EmptyState text="Aucune facture ne correspond à cette recherche." />}</div>}

        {section === "paiements" && <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-4">Date</th><th className="px-5 py-4">Facture</th><th className="px-5 py-4">Mode</th><th className="px-5 py-4">Référence</th><th className="px-5 py-4 text-right">Montant</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredPayments.map((payment) => <tr key={payment.id} className="hover:bg-slate-50/70"><td className="px-5 py-4 text-sm text-slate-500">{dateLabel(payment.payment_date)}</td><td className="px-5 py-4"><p className="font-semibold text-slate-800">{payment.invoices?.invoice_number || "Facture"}</p><p className="mt-1 text-xs text-slate-400">{payment.invoices?.title || "—"}</p></td><td className="px-5 py-4 text-sm text-slate-600">{payment.payment_method || "Non précisé"}</td><td className="px-5 py-4 text-sm text-slate-500">{payment.reference || "—"}</td><td className="px-5 py-4 text-right text-sm font-semibold text-emerald-700">{money(Number(payment.amount) || 0)}</td></tr>)}</tbody></table>{filteredPayments.length === 0 && <EmptyState text="Aucun paiement ne correspond à cette recherche." />}</div>}

        {section === "depenses" && <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-4">Date</th><th className="px-5 py-4">Dépense</th><th className="px-5 py-4">Catégorie</th><th className="px-5 py-4">Mode</th><th className="px-5 py-4 text-right">Montant</th><th className="px-5 py-4 text-right">Justificatif</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredExpenses.map((expense) => <tr key={expense.id} className="hover:bg-slate-50/70"><td className="px-5 py-4 text-sm text-slate-500">{dateLabel(expense.expense_date)}</td><td className="px-5 py-4"><p className="font-semibold text-slate-800">{expense.title}</p>{expense.description && <p className="mt-1 max-w-xs truncate text-xs text-slate-400">{expense.description}</p>}</td><td className="px-5 py-4 text-sm text-slate-600">{expense.category}</td><td className="px-5 py-4 text-sm text-slate-600">{expense.payment_method || "—"}</td><td className="px-5 py-4 text-right text-sm font-semibold text-slate-800">{money(Number(expense.amount) || 0)}</td><td className="px-5 py-4 text-right">{expense.receipt_url ? <a href={expense.receipt_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-violet-700 hover:underline">Consulter</a> : <span className="text-xs text-slate-400">—</span>}</td></tr>)}</tbody></table>{filteredExpenses.length === 0 && <EmptyState text="Aucune dépense ne correspond à cette recherche." />}</div>}
        <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-xs text-slate-400">Les documents affichés proviennent des données déjà enregistrées dans Nexora CRM. Les factures PDF sont générées à la demande.</div>
      </section>
    </main>
  );
}

function EmptyState({ text }: { text: string }) {
  return <div className="flex flex-col items-center px-6 py-14 text-center"><CalendarDays size={28} className="text-slate-300" /><p className="mt-3 text-sm font-medium text-slate-600">{text}</p></div>;
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "../../lib/supabase-browser";

type Invoice = {
  id: string;
  user_id: string;
  client_id: string;
  invoice_number: string;
  title: string | null;
  issue_date: string | null;
  due_date: string | null;
  total_amount: number | string;
  status: string | null;
  created_at: string;
};

type Payment = { id: string; invoice_id: string; amount: number | string; payment_date: string | null };
type Client = { id: string; name: string | null; company: string | null };
type Receivable = Invoice & { paid_amount: number; remaining: number; client: Client | null; is_overdue: boolean };

const money = (value: number) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Number.isFinite(value) ? value : 0) + " FCFA";

const formatDate = (value: string | null | undefined) => {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("fr-FR").format(date);
};

const todayISO = () => {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const statusLabel = (row: Receivable) => row.is_overdue ? "En retard" : row.paid_amount > 0 ? "Partiellement payée" : "En attente";

export default function CreancesPage() {
  const [supabase] = useState(() => createSupabaseBrowserClient());
  const [rows, setRows] = useState<Receivable[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("Toutes");
  const [selected, setSelected] = useState<Receivable | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error("Connecte-toi pour consulter les créances.");

      const { data: membership, error: membershipError } = await supabase
        .from("organization_members")
        .select("organization_id")
        .eq("user_id", user.id)
        .single();
      if (membershipError) throw membershipError;
      if (!membership?.organization_id) throw new Error("Aucune organisation associée à ton compte.");

      // Les règles RLS Supabase déterminent les factures et paiements visibles par le membre.
      const { data: invoiceData, error: invoiceError } = await supabase
        .from("invoices")
        .select("id,user_id,client_id,invoice_number,title,issue_date,due_date,total_amount,status,created_at")
        .order("due_date", { ascending: true });
      if (invoiceError) throw invoiceError;

      const invoices = (invoiceData ?? []) as Invoice[];
      const invoiceIds = invoices.map((invoice) => invoice.id).filter(Boolean);
      let payments: Payment[] = [];
      if (invoiceIds.length) {
        const { data: paymentData, error: paymentError } = await supabase
          .from("payments")
          .select("id,invoice_id,amount,payment_date")
          .in("invoice_id", invoiceIds);
        if (paymentError) throw paymentError;
        payments = (paymentData ?? []) as Payment[];
      }

      const paidByInvoice: Record<string, number> = {};
      payments.forEach((payment) => {
        paidByInvoice[payment.invoice_id] = (paidByInvoice[payment.invoice_id] ?? 0) + (Number(payment.amount) || 0);
      });

      const clientIds = [...new Set(invoices.map((invoice) => invoice.client_id).filter(Boolean))];
      let clientMap: Record<string, Client> = {};
      if (clientIds.length) {
        const { data: clientData, error: clientError } = await supabase
          .from("clients")
          .select("id,name,company")
          .in("id", clientIds);
        // Un comptable peut ne pas avoir accès à la table clients : les créances restent consultables.
        if (!clientError) {
          clientMap = Object.fromEntries(((clientData ?? []) as Client[]).map((client) => [client.id, client]));
        }
      }

      const today = todayISO();
      const receivables = invoices.map((invoice) => {
        const paid = paidByInvoice[invoice.id] ?? 0;
        const total = Number(invoice.total_amount) || 0;
        const remaining = Math.max(0, total - paid);
        const dueDate = invoice.due_date?.slice(0, 10) ?? "";
        return {
          ...invoice,
          paid_amount: paid,
          remaining,
          client: clientMap[invoice.client_id] ?? null,
          is_overdue: remaining > 0 && !!dueDate && dueDate < today,
        };
      }).filter((invoice) => invoice.remaining > 0.0001);

      setRows(receivables);
    } catch (err) {
      console.error("Chargement des créances :", err);
      setError(err instanceof Error ? err.message : "Impossible de charger les créances. Vérifie les accès Supabase.");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => { void loadData(); }, [loadData]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      const clientName = row.client?.company?.trim() || row.client?.name || "";
      const searchable = [row.invoice_number, row.title ?? "", clientName, row.status ?? ""].join(" ").toLowerCase();
      if (query && !searchable.includes(query)) return false;
      const label = statusLabel(row);
      if (statusFilter === "En retard" && label !== "En retard") return false;
      if (statusFilter === "Partiellement payées" && label !== "Partiellement payée") return false;
      if (statusFilter === "En attente" && label !== "En attente") return false;
      return true;
    });
  }, [rows, search, statusFilter]);

  const totalOutstanding = rows.reduce((sum, row) => sum + row.remaining, 0);
  const overdueRows = rows.filter((row) => row.is_overdue);
  const overdueTotal = overdueRows.reduce((sum, row) => sum + row.remaining, 0);
  const partialRows = rows.filter((row) => row.paid_amount > 0);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-600">Gestion financière</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Créances</h1>
            <p className="mt-1 text-sm text-slate-500">Suivi des factures non réglées et des montants restant à encaisser.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void loadData()} disabled={loading} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50">↻ Actualiser</button>
            <Link href="/factures" className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700">Voir les factures</Link>
          </div>
        </div>

        {error && <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"><p className="font-bold">Impossible de charger les créances</p><p className="mt-1">{error}</p><button onClick={() => void loadData()} className="mt-3 rounded-lg bg-red-600 px-3 py-2 font-semibold text-white">Réessayer</button></div>}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm font-medium text-slate-500">Total à encaisser</p><p className="mt-2 text-2xl font-extrabold text-slate-900">{loading ? "…" : money(totalOutstanding)}</p><p className="mt-1 text-xs text-slate-400">Toutes les créances ouvertes</p></div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm font-medium text-slate-500">Créances en retard</p><p className="mt-2 text-2xl font-extrabold text-red-600">{loading ? "…" : money(overdueTotal)}</p><p className="mt-1 text-xs text-slate-400">Échéance dépassée</p></div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm font-medium text-slate-500">Factures ouvertes</p><p className="mt-2 text-2xl font-extrabold text-slate-900">{loading ? "…" : rows.length}</p><p className="mt-1 text-xs text-slate-400">Factures avec un solde restant</p></div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm font-medium text-slate-500">Partiellement réglées</p><p className="mt-2 text-2xl font-extrabold text-amber-600">{loading ? "…" : partialRows.length}</p><p className="mt-1 text-xs text-slate-400">Avec au moins un paiement</p></div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-5 md:flex-row md:items-center md:justify-between">
            <div><h2 className="text-lg font-bold">Suivi des créances</h2><p className="mt-1 text-sm text-slate-500">{filteredRows.length} résultat(s)</p></div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher une facture ou un client…" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-100 sm:w-72" />
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-400"><option>Toutes</option><option>En retard</option><option>Partiellement payées</option><option>En attente</option></select>
            </div>
          </div>

          {loading ? <div className="p-12 text-center text-sm text-slate-500">Chargement des créances…</div> : filteredRows.length === 0 ? (
            <div className="p-12 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-2xl">✓</div><h3 className="mt-4 font-bold text-slate-900">Aucune créance à afficher</h3><p className="mt-1 text-sm text-slate-500">Toutes les factures sont réglées ou aucune facture n'est disponible.</p></div>
          ) : (
            <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-4 font-semibold">Facture</th><th className="px-5 py-4 font-semibold">Client</th><th className="px-5 py-4 font-semibold">Échéance</th><th className="px-5 py-4 text-right font-semibold">Montant initial</th><th className="px-5 py-4 text-right font-semibold">Déjà payé</th><th className="px-5 py-4 text-right font-semibold">Reste dû</th><th className="px-5 py-4 font-semibold">Statut</th><th className="px-5 py-4" /></tr></thead><tbody className="divide-y divide-slate-100">{filteredRows.map((row) => { const clientName = row.client?.company?.trim() || row.client?.name || "Client non accessible"; return <tr key={row.id} className="transition hover:bg-slate-50"><td className="px-5 py-4"><p className="font-bold text-slate-900">{row.invoice_number || "Sans numéro"}</p><p className="mt-1 max-w-[190px] truncate text-xs text-slate-500">{row.title || "Facture"}</p></td><td className="px-5 py-4 font-medium text-slate-700">{clientName}</td><td className="px-5 py-4 text-slate-600">{formatDate(row.due_date)}</td><td className="px-5 py-4 text-right text-slate-600">{money(Number(row.total_amount) || 0)}</td><td className="px-5 py-4 text-right text-emerald-700">{money(row.paid_amount)}</td><td className="px-5 py-4 text-right font-extrabold text-slate-900">{money(row.remaining)}</td><td className="px-5 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${row.is_overdue ? "bg-red-50 text-red-700" : row.paid_amount > 0 ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{statusLabel(row)}</span></td><td className="px-5 py-4 text-right"><button onClick={() => setSelected(row)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">Détails</button></td></tr>; })}</tbody></table></div>
          )}
        </section>

        {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-wider text-violet-600">Détail de la créance</p><h2 className="mt-1 text-xl font-extrabold">{selected.invoice_number || "Facture"}</h2><p className="mt-1 text-sm text-slate-500">{selected.client?.company?.trim() || selected.client?.name || "Client non accessible"}</p></div><button onClick={() => setSelected(null)} className="rounded-lg px-2 py-1 text-xl text-slate-400 hover:bg-slate-100" aria-label="Fermer">×</button></div><div className="mt-6 grid grid-cols-2 gap-3"><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Montant initial</p><p className="mt-1 font-bold">{money(Number(selected.total_amount) || 0)}</p></div><div className="rounded-xl bg-emerald-50 p-4"><p className="text-xs text-emerald-700">Déjà payé</p><p className="mt-1 font-bold text-emerald-800">{money(selected.paid_amount)}</p></div><div className="rounded-xl bg-violet-50 p-4"><p className="text-xs text-violet-700">Reste à payer</p><p className="mt-1 font-extrabold text-violet-800">{money(selected.remaining)}</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Échéance</p><p className="mt-1 font-bold">{formatDate(selected.due_date)}</p></div></div><div className="mt-5 flex flex-wrap justify-end gap-2"><Link href="/factures" className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Consulter les factures</Link><button onClick={() => setSelected(null)} className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-700">Fermer</button></div></div></div>}
      </div>
    </main>
  );
}

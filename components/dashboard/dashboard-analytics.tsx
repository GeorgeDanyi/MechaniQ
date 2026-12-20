"use client";

import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type OrdersPoint = {
  date: string;
  received: number;
  completed: number;
};

type RevenuePoint = {
  month: string;
  revenue: number;
};

type StatusPoint = {
  status: string;
  count: number;
};

type TopCustomer = {
  customer_id: string;
  customer_name: string;
  orders_count: number;
  total_spent: number;
};

const statusLabel: Record<string, string> = {
  received: "Přijato",
  diagnosis: "Diagnostika",
  waiting_parts: "Čekající na díly",
  waiting_customer: "Čeká na zákazníka",
  in_progress: "Opravuje se",
  done: "Hotovo",
  delivered: "Vydáno",
  odlozeno: "Odloženo",
  pozastaveno: "Pozastaveno",
  zruseno: "Zrušeno",
};

const pieColors = ["#3451D1", "#2563eb", "#0284c7", "#0ea5e9", "#22c55e", "#f59e0b", "#64748b"];

const currencyFormatter = new Intl.NumberFormat("cs-CZ", {
  style: "currency",
  currency: "CZK",
  maximumFractionDigits: 0,
});

export function DashboardAnalytics({
  ordersSeries,
  revenueSeries,
  statusSeries,
  topCustomers,
}: {
  ordersSeries: OrdersPoint[];
  revenueSeries: RevenuePoint[];
  statusSeries: StatusPoint[];
  topCustomers: TopCustomer[];
}) {
  const router = useRouter();

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900">Zakázky za posledních 30 dní</h3>
          <div className="mt-3 h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={ordersSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="received" name="Přijaté" stroke="#2563eb" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="completed" name="Dokončené" stroke="#22c55e" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900">Tržby za posledních 6 měsíců</h3>
          <div className="mt-3 h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip formatter={(value) => currencyFormatter.format(Number(value ?? 0))} />
                <Bar dataKey="revenue" name="Tržba" fill="#3451D1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>

      <div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900">Přehled stavů zakázek</h3>
          <div className="mt-3 h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip />
                <Legend formatter={(value) => statusLabel[String(value)] ?? String(value)} />
                <Pie
                  data={statusSeries}
                  dataKey="count"
                  nameKey="status"
                  innerRadius={70}
                  outerRadius={110}
                  paddingAngle={2}
                  onClick={(item) => {
                    const status = (item as { status?: string } | null)?.status;
                    if (!status) return;
                    router.push(`/dashboard/zakazky?status=${status}`);
                  }}
                >
                  {statusSeries.map((entry, index) => (
                    <Cell key={entry.status} fill={pieColors[index % pieColors.length]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs text-ink-secondary">Klikněte na výsek pro přechod na seznam zakázek v daném stavu.</p>
        </article>

        <article className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-4 py-3">
            <h3 className="text-base font-semibold text-slate-900">Top 10 zákazníků</h3>
          </div>
          <div className="space-y-2 p-3 md:hidden">
            {topCustomers.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-ink-secondary">
                V tomto období nejsou dostupná data.
              </p>
            ) : (
              topCustomers.map((customer) => (
                <article
                  key={`mobile-${customer.customer_id}`}
                  onClick={() => router.push(`/dashboard/zakaznici/${customer.customer_id}`)}
                  className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 p-3 hover:bg-slate-100"
                >
                  <p className="font-medium text-slate-900">{customer.customer_name}</p>
                  <p className="mt-1 text-sm text-slate-600">Zakázky: {customer.orders_count}</p>
                  <p className="text-sm font-semibold text-slate-900">{currencyFormatter.format(customer.total_spent)}</p>
                </article>
              ))
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="hidden w-full min-w-[620px] text-sm md:table">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">Zákazník</th>
                  <th className="px-4 py-3 text-right">Počet zakázek</th>
                  <th className="px-4 py-3 text-right">Celkem utraceno</th>
                </tr>
              </thead>
              <tbody>
                {topCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-10 text-center text-ink-secondary">
                      V tomto období nejsou dostupná data.
                    </td>
                  </tr>
                ) : (
                  topCustomers.map((customer) => (
                    <tr
                      key={customer.customer_id}
                      onClick={() => router.push(`/dashboard/zakaznici/${customer.customer_id}`)}
                      className="cursor-pointer border-t border-slate-200 hover:bg-slate-50"
                    >
                      <td className="px-4 py-3 font-medium text-slate-900">{customer.customer_name}</td>
                      <td className="px-4 py-3 text-right text-slate-700">{customer.orders_count}</td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {currencyFormatter.format(customer.total_spent)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </article>
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from 'recharts';
import { Download, Image as ImageIcon, Printer } from 'lucide-react';
import { apiDownload, apiFetch } from '../api';
import { exportChartToPng } from '../utils/helpers';

const COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

export default function AnalyticsPage({ notify }) {
  const [data, setData] = useState(null);
  const [dates, setDates] = useState({ date_from: '', date_to: '' });
  const lineRef = useRef(null);
  const barRef = useRef(null);
  const pieRef = useRef(null);

  const load = () => {
    const params = new URLSearchParams();
    if (dates.date_from) params.append('date_from', dates.date_from);
    if (dates.date_to) params.append('date_to', dates.date_to);
    apiFetch(`/api/analytics/dashboard?${params.toString()}`)
      .then(setData)
      .catch((e) => notify(e.message, 'error'));
  };

  useEffect(() => {
    load();
  }, [dates]);

  if (!data) return <div className="text-slate-500">Загрузка статистики...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border no-print">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <input type="date" className="border rounded-lg px-3 py-1.5 text-sm flex-1 sm:flex-initial" value={dates.date_from} onChange={(e) => setDates({ ...dates, date_from: e.target.value })} />
          <span className="text-slate-400">—</span>
          <input type="date" className="border rounded-lg px-3 py-1.5 text-sm flex-1 sm:flex-initial" value={dates.date_to} onChange={(e) => setDates({ ...dates, date_to: e.target.value })} />
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <button
            onClick={() => window.print()}
            className="bg-white border hover:bg-slate-50 px-3.5 py-2 rounded-lg text-sm flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" /> Печать / PDF
          </button>
          <button
            onClick={() => apiDownload('/api/io/export/sales-csv', 'sales_report.csv').catch((e) => notify(e.message, 'error'))}
            className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm flex items-center gap-2"
          >
            <Download className="w-4 h-4" /> Отчет по продажам (CSV)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          ['Чистая выручка', `${Number(data.kpi.net_revenue).toLocaleString('ru-RU')} ₽`],
          ['Заказов', data.kpi.total_orders],
          ['Средний чек', `${Number(data.kpi.avg_check).toLocaleString('ru-RU')} ₽`],
          ['Продано / Возвращено пар', `${data.kpi.total_pairs_sold} / ${data.kpi.total_pairs_returned}`],
        ].map(([label, val]) => (
          <div key={label} className="bg-white p-4 rounded-xl border shadow-xs">
            <div className="text-xs text-slate-500">{label}</div>
            <div className="text-xl sm:text-2xl font-bold mt-1">{val}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div ref={lineRef} className="bg-white p-5 rounded-xl border">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-semibold">Динамика выручки по датам (₽)</h3>
            <button onClick={() => exportChartToPng(lineRef.current, 'revenue_by_date.png')} className="no-print text-xs text-indigo-600 hover:underline flex items-center gap-1">
              <ImageIcon className="w-3.5 h-3.5" /> PNG
            </button>
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={data.by_date}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="net_revenue" name="Выручка" stroke="#4f46e5" strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div ref={barRef} className="bg-white p-5 rounded-xl border">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-semibold">Выручка по категориям (₽)</h3>
            <button onClick={() => exportChartToPng(barRef.current, 'revenue_by_category.png')} className="no-print text-xs text-indigo-600 hover:underline flex items-center gap-1">
              <ImageIcon className="w-3.5 h-3.5" /> PNG
            </button>
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={data.by_category}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="revenue" name="Выручка" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div ref={pieRef} className="bg-white p-5 rounded-xl border">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-semibold">Распределение заказов по статусам</h3>
            <button onClick={() => exportChartToPng(pieRef.current, 'orders_by_status.png')} className="no-print text-xs text-indigo-600 hover:underline flex items-center gap-1">
              <ImageIcon className="w-3.5 h-3.5" /> PNG
            </button>
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={data.by_status} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                {data.by_status.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white p-5 rounded-xl border">
          <div className="flex justify-between items-center gap-2 mb-4">
            <h3 className="font-semibold">Топ продаваемых моделей</h3>
            <span className="text-xs text-slate-400">Топ-7</span>
          </div>
          {data.top_products.length === 0 ? (
            <div className="text-sm text-slate-500">Нет данных о продажах за выбранный период.</div>
          ) : (
            <div className="space-y-2 text-sm">
              {data.top_products.map((p, idx) => (
                <div key={p.name} className="flex justify-between items-center gap-3 border-b pb-2">
                  <span className="min-w-0 truncate">{idx + 1}. {p.name} <span className="text-slate-500">({p.pairs_sold} пар)</span></span>
                  <span className="font-semibold shrink-0">{Number(p.revenue).toLocaleString('ru-RU')} ₽</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white p-5 rounded-xl border lg:col-span-2">
          <div className="flex justify-between items-center gap-2 mb-4">
            <h3 className="font-semibold">Топ непродаваемых товаров</h3>
            <span className="text-xs text-slate-400">Топ-7 с минимальными продажами</span>
          </div>
          {!data.least_selling_products || data.least_selling_products.length === 0 ? (
            <div className="text-sm text-slate-500">Нет активных товаров в каталоге.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-sm">
              {data.least_selling_products.map((p, idx) => (
                <div key={p.product_id} className="flex justify-between items-center gap-3 border-b pb-2">
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      {idx + 1}. {p.brand_name} {p.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {p.category_name} · на складе: {p.total_stock} шт.
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`font-semibold ${Number(p.pairs_sold) === 0 ? 'text-rose-600' : 'text-slate-700'}`}>
                      {p.pairs_sold} пар
                    </div>
                    <div className="text-xs text-slate-400">{Number(p.revenue).toLocaleString('ru-RU')} ₽</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
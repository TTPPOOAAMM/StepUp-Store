import React, { useEffect, useState } from 'react';
import {
  Download, Upload, AlertTriangle, Edit3, Layers, Eye, X, Phone, Mail, RotateCcw, Plus, Search, Clock,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../api';
import { FALLBACK_SHOE_IMG, ORDER_STATUS_META, formatDeliveryDaysLabel, formatDeliveryWindow } from '../utils/helpers';

export default function ManagerPage({ notify }) {
  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [orderFilter, setOrderFilter] = useState({ search: '', status_code: '' });
  const [statuses, setStatuses] = useState([]);
  const [products, setProducts] = useState([]);
  const [filters, setFilters] = useState({ categories: [], brands: [] });
  const [lowStock, setLowStock] = useState([]);
  const [discounts, setDiscounts] = useState([]);
  const [returnsList, setReturnsList] = useState([]);

  const [activeOrder, setActiveOrder] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnForm, setReturnForm] = useState({ quantity: 1, reason: '', restock: true });
  const [editProd, setEditProd] = useState(null);
  const [variantsProd, setVariantsProd] = useState(null);
  const [newVariant, setNewVariant] = useState({ sku: '', size_eu: '42', color: 'Черный', stock_quantity: '5' });

  const [newProd, setNewProd] = useState({
    category_id: '', brand_id: '', name: '', description: '',
    base_price: '', gender: 'unisex', season: 'demi', material: 'Натуральная кожа', image_url: '',
  });
  const [newCategory, setNewCategory] = useState({ name: '', description: '' });
  const [newBrand, setNewBrand] = useState({ name: '', country: '' });
  const [newDiscount, setNewDiscount] = useState({
    product_id: '', discount_percent: '15',
    start_date: new Date().toISOString().slice(0, 16),
    end_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 16),
  });

  const loadOrders = () => {
    const params = new URLSearchParams();
    if (orderFilter.search) params.append('search', orderFilter.search);
    if (orderFilter.status_code) params.append('status_code', orderFilter.status_code);
    return apiFetch(`/api/orders?${params.toString()}`).then(setOrders);
  };

  const loadData = async () => {
    try {
      const [, d, p, f, ls, disc, ret] = await Promise.all([
        loadOrders(),
        apiFetch('/api/orders/dictionaries'),
        apiFetch('/api/catalog/products'),
        apiFetch('/api/catalog/filters'),
        apiFetch('/api/catalog/low-stock'),
        apiFetch('/api/catalog/discounts'),
        apiFetch('/api/returns'),
      ]);
      setStatuses(d.statuses);
      setProducts(p);
      setFilters(f);
      setLowStock(ls);
      setDiscounts(disc);
      setReturnsList(ret);
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    loadOrders().catch((e) => notify(e.message, 'error'));
  }, [orderFilter]);

  const openOrderModal = async (orderId) => {
    try {
      const detail = await apiFetch(`/api/orders/${orderId}`);
      setActiveOrder(detail);
      setReturnTarget(null);
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const updateOrder = async (orderId, payload) => {
    try {
      await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      notify(`Заказ #${orderId} обновлен`);
      loadData();
      if (activeOrder?.order_id === orderId) openOrderModal(orderId);
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const submitReturn = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/returns', {
        method: 'POST',
        body: JSON.stringify({
          order_item_id: returnTarget.order_item_id,
          quantity: Number(returnForm.quantity),
          reason: returnForm.reason,
          restock: returnForm.restock,
        }),
      });
      notify('Возврат оформлен');
      setReturnTarget(null);
      setReturnForm({ quantity: 1, reason: '', restock: true });
      openOrderModal(activeOrder.order_id);
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const createProduct = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/catalog/products', {
        method: 'POST',
        body: JSON.stringify({
          ...newProd,
          category_id: Number(newProd.category_id),
          brand_id: Number(newProd.brand_id),
          base_price: Number(newProd.base_price),
        }),
      });
      notify('Товар добавлен в каталог');
      setNewProd({ ...newProd, name: '', description: '', base_price: '', image_url: '' });
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const saveEditProduct = async (e) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/catalog/products/${editProd.product_id}`, {
        method: 'PUT',
        body: JSON.stringify({
          category_id: Number(editProd.category_id),
          brand_id: Number(editProd.brand_id),
          name: editProd.name,
          description: editProd.description || '',
          base_price: Number(editProd.base_price),
          gender: editProd.gender,
          season: editProd.season,
          material: editProd.material,
          image_url: editProd.image_url || null,
          is_active: true,
        }),
      });
      notify('Модель обновлена');
      setEditProd(null);
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const openVariantsModal = async (productId) => {
    try {
      const detail = await apiFetch(`/api/catalog/products/${productId}`);
      setVariantsProd(detail);
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const addVariant = async (e) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/catalog/products/${variantsProd.product_id}/variants`, {
        method: 'POST',
        body: JSON.stringify({
          sku: newVariant.sku,
          size_eu: Number(newVariant.size_eu),
          color: newVariant.color,
          stock_quantity: Number(newVariant.stock_quantity),
        }),
      });
      notify('Размер добавлен на склад');
      setNewVariant({ sku: '', size_eu: '42', color: 'Черный', stock_quantity: '5' });
      openVariantsModal(variantsProd.product_id);
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const updateStock = async (variantId, qty, refreshProductId = null) => {
    try {
      await apiFetch(`/api/catalog/variants/${variantId}/stock`, {
        method: 'PATCH',
        body: JSON.stringify({ stock_quantity: Number(qty) }),
      });
      notify('Остаток обновлен');
      if (refreshProductId) openVariantsModal(refreshProductId);
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const deleteProduct = async (id) => {
    if (!confirm('Скрыть товар из активного каталога?')) return;
    try {
      await apiFetch(`/api/catalog/products/${id}`, { method: 'DELETE' });
      notify('Товар удален из каталога');
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const createCategory = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/catalog/categories', { method: 'POST', body: JSON.stringify(newCategory) });
      notify('Категория добавлена');
      setNewCategory({ name: '', description: '' });
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const createBrand = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/catalog/brands', { method: 'POST', body: JSON.stringify(newBrand) });
      notify('Бренд добавлен');
      setNewBrand({ name: '', country: '' });
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const createDiscount = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/catalog/discounts', {
        method: 'POST',
        body: JSON.stringify({
          product_id: Number(newDiscount.product_id),
          discount_percent: Number(newDiscount.discount_percent),
          start_date: new Date(newDiscount.start_date).toISOString(),
          end_date: new Date(newDiscount.end_date).toISOString(),
        }),
      });
      notify('Скидка создана');
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const importCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch('/api/io/import/catalog-csv', { method: 'POST', body: fd });
      notify(res.message);
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
    e.target.value = '';
  };

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              ['orders', 'Заказы и возвраты'],
              ['catalog', 'Каталог и склад'],
              ['dicts', 'Категории и бренды'],
              ['discounts', 'Скидки и акции'],
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`px-3.5 sm:px-4 py-2 rounded-xl text-sm font-medium transition ${
                  tab === key ? 'bg-indigo-600 text-white shadow-sm' : 'bg-white border text-slate-700 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => apiDownload('/api/io/export/catalog-csv', 'catalog_export.csv').catch((e) => notify(e.message, 'error'))}
              className="bg-white border px-3 py-2 rounded-xl text-sm flex items-center gap-1.5 hover:bg-slate-50"
            >
              <Download className="w-4 h-4" /> Экспорт CSV
            </button>
            <label className="bg-white border px-3 py-2 rounded-xl text-sm flex items-center gap-1.5 hover:bg-slate-50 cursor-pointer">
              <Upload className="w-4 h-4" /> Импорт CSV
              <input type="file" accept=".csv" className="hidden" onChange={importCsv} />
            </label>
          </div>
        </div>

        {tab === 'orders' && (
          <div className="space-y-6">
            <div className="bg-white p-3 rounded-xl border flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  placeholder="Поиск по № заказа, товару, категории, ФИО или email..."
                  className="w-full pl-9 pr-3 py-1.5 border rounded-lg text-sm"
                  value={orderFilter.search}
                  onChange={(e) => setOrderFilter({ ...orderFilter, search: e.target.value })}
                />
              </div>
              <select
                className="border rounded-lg px-3 py-1.5 text-sm"
                value={orderFilter.status_code}
                onChange={(e) => setOrderFilter({ ...orderFilter, status_code: e.target.value })}
              >
                <option value="">Все статусы</option>
                {statuses.map((s) => <option key={s.status_code} value={s.status_code}>{s.status_name}</option>)}
              </select>
            </div>

            <div className="bg-white rounded-xl border overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm text-left">
                <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                  <tr>
                    <th className="p-3">№</th>
                    <th className="p-3">Покупатель и товары</th>
                    <th className="p-3">Сумма</th>
                    <th className="p-3">Оплата</th>
                    <th className="p-3">Статус</th>
                    <th className="p-3 text-right">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {orders.map((o) => {
                    const badge = ORDER_STATUS_META[o.status_code]?.badge || 'bg-slate-100';
                    return (
                      <tr key={o.order_id} className="hover:bg-slate-50/70">
                        <td className="p-3 font-semibold whitespace-nowrap">#{o.order_id}</td>
                        <td className="p-3">
                          <div className="font-medium">{o.customer_name}</div>
                          <div className="text-xs text-slate-400">{o.customer_email}</div>
                          {o.items?.length > 0 && (
                            <div className="text-xs text-slate-600 mt-1 truncate max-w-xs">
                              {o.items.map((it) => `${it.brand_name} ${it.product_name} (${it.quantity})`).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="p-3 font-medium whitespace-nowrap">
                          {Number(o.total_amount).toLocaleString('ru-RU')} ₽
                          <div className="text-xs text-slate-400 font-normal">{o.delivery_method}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={o.is_paid}
                              onChange={(e) => updateOrder(o.order_id, { status_code: o.status_code, is_paid: e.target.checked })}
                            />
                            <span className={o.is_paid ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                              {o.is_paid ? 'Оплачен' : 'Не оплачен'}
                            </span>
                          </label>
                        </td>
                        <td className="p-3">
                          <select
                            className={`border rounded-lg px-2 py-1 text-xs font-medium ${badge}`}
                            value={o.status_code}
                            onChange={(e) => updateOrder(o.order_id, { status_code: e.target.value })}
                          >
                            {statuses.map((s) => (
                              <option key={s.status_code} value={s.status_code} className="bg-white text-slate-900">
                                {s.status_name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => openOrderModal(o.order_id)}
                            className="text-indigo-600 hover:bg-indigo-50 px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" /> Детали / Возврат
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="bg-white p-4 rounded-xl border">
              <h3 className="font-semibold mb-3">Оформленные возвраты ({returnsList.length})</h3>
              <div className="space-y-2 text-sm">
                {returnsList.map((r) => (
                  <div key={r.return_id} className="flex flex-wrap justify-between border-b pb-2 gap-2">
                    <span>
                      Заказ #{r.order_id} — <b>{r.product_name}</b> (EU {r.size_eu}, {r.quantity} шт.) · {r.reason}
                      {r.restocked && <span className="ml-2 text-xs text-emerald-600">(возвращен на склад)</span>}
                    </span>
                    <span className="font-medium text-rose-600">-{Number(r.refund_amount).toLocaleString('ru-RU')} ₽</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'catalog' && (
          <div className="space-y-6">
            {lowStock.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl">
                <h3 className="font-semibold text-amber-900 flex items-center gap-2 mb-3">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> Позиции с низким остатком (≤ 5 шт.)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                  {lowStock.map((v) => (
                    <div key={v.variant_id} className="bg-white p-2.5 rounded-lg border flex justify-between items-center gap-2">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{v.brand_name} {v.product_name}</div>
                        <div className="text-slate-500 truncate">EU {v.size_eu} · {v.color} · {v.sku}</div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        defaultValue={v.stock_quantity}
                        onBlur={(e) => updateStock(v.variant_id, e.target.value)}
                        className="w-16 border rounded px-2 py-1 text-center font-bold shrink-0"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={createProduct} className="bg-white p-4 rounded-xl border grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <h3 className="sm:col-span-2 md:col-span-4 font-semibold">Добавить новую модель обуви</h3>
              <input required placeholder="Название модели" className="border rounded-lg px-3 py-2 text-sm" value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} />
              <select required className="border rounded-lg px-3 py-2 text-sm" value={newProd.category_id} onChange={(e) => setNewProd({ ...newProd, category_id: e.target.value })}>
                <option value="">Категория</option>
                {filters.categories.map((c) => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
              </select>
              <select required className="border rounded-lg px-3 py-2 text-sm" value={newProd.brand_id} onChange={(e) => setNewProd({ ...newProd, brand_id: e.target.value })}>
                <option value="">Бренд</option>
                {filters.brands.map((b) => <option key={b.brand_id} value={b.brand_id}>{b.name}</option>)}
              </select>
              <input required type="number" placeholder="Цена (₽)" className="border rounded-lg px-3 py-2 text-sm" value={newProd.base_price} onChange={(e) => setNewProd({ ...newProd, base_price: e.target.value })} />
              <select className="border rounded-lg px-3 py-2 text-sm" value={newProd.gender} onChange={(e) => setNewProd({ ...newProd, gender: e.target.value })}>
                <option value="unisex">Унисекс</option>
                <option value="men">Мужская</option>
                <option value="women">Женская</option>
                <option value="kids">Детская</option>
              </select>
              <select className="border rounded-lg px-3 py-2 text-sm" value={newProd.season} onChange={(e) => setNewProd({ ...newProd, season: e.target.value })}>
                <option value="demi">Демисезон</option>
                <option value="winter">Зима</option>
                <option value="summer">Лето</option>
                <option value="all">Всесезонная</option>
              </select>
              <input required placeholder="Материал" className="border rounded-lg px-3 py-2 text-sm" value={newProd.material} onChange={(e) => setNewProd({ ...newProd, material: e.target.value })} />
              <input placeholder="URL изображения" className="border rounded-lg px-3 py-2 text-sm" value={newProd.image_url} onChange={(e) => setNewProd({ ...newProd, image_url: e.target.value })} />
              <input placeholder="Описание модели" className="border rounded-lg px-3 py-2 text-sm sm:col-span-2 md:col-span-3" value={newProd.description} onChange={(e) => setNewProd({ ...newProd, description: e.target.value })} />
              <button className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg px-4 py-2 text-sm font-medium">Добавить</button>
            </form>

            <div className="bg-white rounded-xl border overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm text-left">
                <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                  <tr>
                    <th className="p-3">ID</th>
                    <th className="p-3">Модель</th>
                    <th className="p-3">Категория / Бренд</th>
                    <th className="p-3">Цена</th>
                    <th className="p-3">Остаток</th>
                    <th className="p-3 text-right">Управление</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {products.map((p) => (
                    <tr key={p.product_id} className="hover:bg-slate-50/70">
                      <td className="p-3">{p.product_id}</td>
                      <td className="p-3 font-medium">{p.name}</td>
                      <td className="p-3 text-slate-500">{p.category_name} / {p.brand_name}</td>
                      <td className="p-3 whitespace-nowrap">{Number(p.effective_price).toLocaleString('ru-RU')} ₽</td>
                      <td className="p-3">{p.total_stock}</td>
                      <td className="p-3 text-right space-x-2 whitespace-nowrap">
                        <button onClick={() => openVariantsModal(p.product_id)} className="text-indigo-600 hover:underline text-xs inline-flex items-center gap-1">
                          <Layers className="w-3.5 h-3.5" /> Размеры/Склад
                        </button>
                        <button onClick={() => setEditProd({ ...p })} className="text-slate-700 hover:underline text-xs inline-flex items-center gap-1">
                          <Edit3 className="w-3.5 h-3.5" /> Изменить
                        </button>
                        <button onClick={() => deleteProduct(p.product_id)} className="text-rose-600 text-xs hover:underline">
                          Удалить
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'dicts' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white p-5 rounded-xl border space-y-4">
              <h3 className="font-bold">Категории ({filters.categories.length})</h3>
              <form onSubmit={createCategory} className="space-y-2">
                <input required placeholder="Название категории" className="w-full border rounded-lg px-3 py-2 text-sm" value={newCategory.name} onChange={(e) => setNewCategory({ ...newCategory, name: e.target.value })} />
                <input placeholder="Описание" className="w-full border rounded-lg px-3 py-2 text-sm" value={newCategory.description} onChange={(e) => setNewCategory({ ...newCategory, description: e.target.value })} />
                <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm flex items-center gap-1">
                  <Plus className="w-4 h-4" /> Добавить категорию
                </button>
              </form>
              <div className="divide-y text-sm">
                {filters.categories.map((c) => (
                  <div key={c.category_id} className="py-2">
                    <div className="font-medium">{c.name}</div>
                    {c.description && <div className="text-xs text-slate-500">{c.description}</div>}
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border space-y-4">
              <h3 className="font-bold">Бренды ({filters.brands.length})</h3>
              <form onSubmit={createBrand} className="space-y-2">
                <input required placeholder="Название бренда" className="w-full border rounded-lg px-3 py-2 text-sm" value={newBrand.name} onChange={(e) => setNewBrand({ ...newBrand, name: e.target.value })} />
                <input placeholder="Страна происхождения" className="w-full border rounded-lg px-3 py-2 text-sm" value={newBrand.country} onChange={(e) => setNewBrand({ ...newBrand, country: e.target.value })} />
                <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm flex items-center gap-1">
                  <Plus className="w-4 h-4" /> Добавить бренд
                </button>
              </form>
              <div className="divide-y text-sm">
                {filters.brands.map((b) => (
                  <div key={b.brand_id} className="py-2 flex justify-between gap-2">
                    <span className="font-medium">{b.name}</span>
                    <span className="text-xs text-slate-500">{b.country || '—'}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'discounts' && (
          <div className="space-y-4">
            <form onSubmit={createDiscount} className="bg-white p-4 rounded-xl border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <select required className="border rounded-lg px-3 py-2 text-sm" value={newDiscount.product_id} onChange={(e) => setNewDiscount({ ...newDiscount, product_id: e.target.value })}>
                <option value="">Выберите товар</option>
                {products.map((p) => <option key={p.product_id} value={p.product_id}>{p.brand_name} {p.name}</option>)}
              </select>
              <input required type="number" min="1" max="90" placeholder="Скидка %" className="border rounded-lg px-3 py-2 text-sm" value={newDiscount.discount_percent} onChange={(e) => setNewDiscount({ ...newDiscount, discount_percent: e.target.value })} />
              <input required type="datetime-local" className="border rounded-lg px-3 py-2 text-sm" value={newDiscount.start_date} onChange={(e) => setNewDiscount({ ...newDiscount, start_date: e.target.value })} />
              <input required type="datetime-local" className="border rounded-lg px-3 py-2 text-sm" value={newDiscount.end_date} onChange={(e) => setNewDiscount({ ...newDiscount, end_date: e.target.value })} />
              <button className="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm font-medium sm:col-span-2 lg:col-span-1">Установить скидку</button>
            </form>

            <div className="bg-white rounded-xl border divide-y text-sm">
              {discounts.map((d) => (
                <div key={d.discount_id} className="p-3 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
                  <div>
                    <b>{d.product_name}</b> — <span className="text-rose-600 font-bold">-{Number(d.discount_percent)}%</span>
                    <div className="text-xs text-slate-500">
                      {new Date(d.start_date).toLocaleDateString('ru-RU')} — {new Date(d.end_date).toLocaleDateString('ru-RU')}
                    </div>
                  </div>
                  <button
                    onClick={() => apiFetch(`/api/catalog/discounts/${d.discount_id}`, { method: 'DELETE' }).then(loadData)}
                    className="text-rose-600 text-xs hover:underline self-start sm:self-auto"
                  >
                    Удалить
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {activeOrder && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 !mt-0"
          onClick={(e) => { if (e.target === e.currentTarget) setActiveOrder(null); }}
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <div className="flex justify-between items-start gap-3">
              <div>
                <h3 className="text-xl font-bold">Заказ #{activeOrder.order_id} ({activeOrder.status_name})</h3>
                <div className="text-xs text-slate-500">{new Date(activeOrder.created_at).toLocaleString('ru-RU')}</div>
              </div>
              <button onClick={() => setActiveOrder(null)} className="p-1 hover:bg-slate-100 rounded-lg shrink-0"><X className="w-5 h-5" /></button>
            </div>

            <div className="bg-indigo-50/70 border border-indigo-100 p-4 rounded-xl text-sm space-y-1.5">
              <div className="font-semibold text-indigo-950">Покупатель: {activeOrder.customer_name}</div>
              <div className="flex flex-wrap gap-3 sm:gap-4 text-xs">
                <a href={`mailto:${activeOrder.customer_email}`} className="text-indigo-700 hover:underline inline-flex items-center gap-1 break-all">
                  <Mail className="w-3.5 h-3.5 shrink-0" /> {activeOrder.customer_email}
                </a>
                {activeOrder.customer_phone && (
                  <a href={`tel:${activeOrder.customer_phone}`} className="text-indigo-700 hover:underline inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 shrink-0" /> {activeOrder.customer_phone}
                  </a>
                )}
              </div>
              <div className="text-xs text-slate-700 break-words"><b>Адрес доставки:</b> {activeOrder.delivery_address}</div>
              {!['delivered', 'cancelled', 'returned'].includes(activeOrder.status_code) && (
                <div className="text-xs text-indigo-700 font-medium flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Примерный срок доставки: {formatDeliveryWindow(activeOrder.created_at, activeOrder.estimated_days_min, activeOrder.estimated_days_max)}{' '}
                    ({formatDeliveryDaysLabel(activeOrder.estimated_days_min, activeOrder.estimated_days_max)})
                  </span>
                </div>
              )}
            </div>

            <div className="divide-y border rounded-xl">
              {activeOrder.items.map((it) => {
                const canReturn = ['delivered', 'returned'].includes(activeOrder.status_code) && it.quantity > it.returned_qty;
                return (
                  <div key={it.order_item_id} className="p-3 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 text-sm">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={it.image_url || FALLBACK_SHOE_IMG}
                        onError={(e) => { e.currentTarget.src = FALLBACK_SHOE_IMG; }}
                        alt={it.product_name}
                        className="w-11 h-11 rounded-lg object-cover bg-slate-100 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-medium truncate">{it.brand_name} {it.product_name}</div>
                        <div className="text-xs text-slate-500">
                          EU {it.size_eu} · {it.color} · {it.sku} · {it.quantity} шт. × {Number(it.unit_price).toLocaleString('ru-RU')} ₽
                          {it.returned_qty > 0 && <span className="ml-2 text-purple-600">(возвращено: {it.returned_qty})</span>}
                        </div>
                      </div>
                    </div>
                    {canReturn && (
                      <button
                        onClick={() => {
                          setReturnTarget(it);
                          setReturnForm({ quantity: it.quantity - it.returned_qty, reason: '', restock: true });
                        }}
                        className="text-xs bg-purple-50 text-purple-700 hover:bg-purple-100 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 shrink-0 self-start sm:self-auto"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Возврат
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {returnTarget && (
              <form onSubmit={submitReturn} className="bg-purple-50 border border-purple-200 p-4 rounded-xl space-y-3 text-sm">
                <div className="font-semibold text-purple-950">
                  Оформление возврата: {returnTarget.product_name} (EU {returnTarget.size_eu})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="number"
                    min="1"
                    max={returnTarget.quantity - returnTarget.returned_qty}
                    required
                    className="border rounded-lg px-3 py-1.5 bg-white"
                    value={returnForm.quantity}
                    onChange={(e) => setReturnForm({ ...returnForm, quantity: e.target.value })}
                  />
                  <input
                    required
                    minLength={3}
                    placeholder="Причина возврата"
                    className="border rounded-lg px-3 py-1.5 bg-white sm:col-span-2"
                    value={returnForm.reason}
                    onChange={(e) => setReturnForm({ ...returnForm, reason: e.target.value })}
                  />
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={returnForm.restock} onChange={(e) => setReturnForm({ ...returnForm, restock: e.target.checked })} />
                  Вернуть пару на склад (увеличить остаток)
                </label>
                <div className="flex gap-2">
                  <button className="bg-purple-700 text-white px-4 py-1.5 rounded-lg text-xs font-medium">Подтвердить возврат</button>
                  <button type="button" onClick={() => setReturnTarget(null)} className="text-xs px-3 py-1.5">Отмена</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {editProd && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 !mt-0"
          onClick={(e) => { if (e.target === e.currentTarget) setEditProd(null); }}
        >
          <form onSubmit={saveEditProduct} className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-3">
            <div className="flex justify-between items-center gap-2">
              <h3 className="text-lg font-bold">Редактировать модель #{editProd.product_id}</h3>
              <button type="button" onClick={() => setEditProd(null)}><X className="w-5 h-5" /></button>
            </div>
            <input required placeholder="Название" className="w-full border rounded-lg px-3 py-2 text-sm" value={editProd.name} onChange={(e) => setEditProd({ ...editProd, name: e.target.value })} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select className="border rounded-lg px-3 py-2 text-sm" value={editProd.category_id} onChange={(e) => setEditProd({ ...editProd, category_id: e.target.value })}>
                {filters.categories.map((c) => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
              </select>
              <select className="border rounded-lg px-3 py-2 text-sm" value={editProd.brand_id} onChange={(e) => setEditProd({ ...editProd, brand_id: e.target.value })}>
                {filters.brands.map((b) => <option key={b.brand_id} value={b.brand_id}>{b.name}</option>)}
              </select>
              <input required type="number" step="0.01" className="border rounded-lg px-3 py-2 text-sm" value={editProd.base_price} onChange={(e) => setEditProd({ ...editProd, base_price: e.target.value })} />
              <input required placeholder="Материал" className="border rounded-lg px-3 py-2 text-sm" value={editProd.material} onChange={(e) => setEditProd({ ...editProd, material: e.target.value })} />
              <select className="border rounded-lg px-3 py-2 text-sm" value={editProd.gender} onChange={(e) => setEditProd({ ...editProd, gender: e.target.value })}>
                <option value="unisex">Унисекс</option><option value="men">Мужская</option><option value="women">Женская</option><option value="kids">Детская</option>
              </select>
              <select className="border rounded-lg px-3 py-2 text-sm" value={editProd.season} onChange={(e) => setEditProd({ ...editProd, season: e.target.value })}>
                <option value="demi">Демисезон</option><option value="winter">Зима</option><option value="summer">Лето</option><option value="all">Всесезонная</option>
              </select>
            </div>
            <input placeholder="URL изображения" className="w-full border rounded-lg px-3 py-2 text-sm" value={editProd.image_url || ''} onChange={(e) => setEditProd({ ...editProd, image_url: e.target.value })} />
            <textarea rows={2} placeholder="Описание" className="w-full border rounded-lg px-3 py-2 text-sm" value={editProd.description || ''} onChange={(e) => setEditProd({ ...editProd, description: e.target.value })} />
            <button className="w-full bg-indigo-600 text-white py-2 rounded-xl text-sm font-medium">Сохранить изменения</button>
          </form>
        </div>
      )}

      {variantsProd && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 !mt-0"
          onClick={(e) => { if (e.target === e.currentTarget) setVariantsProd(null); }}
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <div className="flex justify-between items-center gap-2">
              <h3 className="text-lg font-bold">Размеры и склад: {variantsProd.brand_name} {variantsProd.name}</h3>
              <button onClick={() => setVariantsProd(null)} className="shrink-0"><X className="w-5 h-5" /></button>
            </div>

            <div className="divide-y border rounded-xl text-sm">
              {variantsProd.variants.length === 0 ? (
                <div className="p-4 text-slate-500 text-center">У модели пока нет добавленных размеров.</div>
              ) : (
                variantsProd.variants.map((v) => (
                  <div key={v.variant_id} className="p-3 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
                    <div>
                      <span className="font-semibold">EU {v.size_eu}</span> · {v.color}
                      <span className="ml-2 font-mono text-xs text-slate-400">{v.sku}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500">Остаток:</span>
                      <input
                        type="number"
                        min="0"
                        defaultValue={v.stock_quantity}
                        onBlur={(e) => updateStock(v.variant_id, e.target.value, variantsProd.product_id)}
                        className="w-20 border rounded-lg px-2 py-1 text-center font-semibold"
                      />
                    </div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={addVariant} className="bg-slate-50 p-4 rounded-xl grid grid-cols-1 sm:grid-cols-5 gap-2">
              <input required placeholder="SKU (артикул)" className="border rounded-lg px-2.5 py-1.5 text-sm bg-white sm:col-span-2" value={newVariant.sku} onChange={(e) => setNewVariant({ ...newVariant, sku: e.target.value })} />
              <input required type="number" step="0.5" min="16" max="52" placeholder="EU" className="border rounded-lg px-2.5 py-1.5 text-sm bg-white" value={newVariant.size_eu} onChange={(e) => setNewVariant({ ...newVariant, size_eu: e.target.value })} />
              <input required placeholder="Цвет" className="border rounded-lg px-2.5 py-1.5 text-sm bg-white" value={newVariant.color} onChange={(e) => setNewVariant({ ...newVariant, color: e.target.value })} />
              <input required type="number" min="0" placeholder="Кол-во" className="border rounded-lg px-2.5 py-1.5 text-sm bg-white" value={newVariant.stock_quantity} onChange={(e) => setNewVariant({ ...newVariant, stock_quantity: e.target.value })} />
              <button className="sm:col-span-5 bg-indigo-600 text-white py-2 rounded-lg text-sm font-medium">
                Добавить размер на склад
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
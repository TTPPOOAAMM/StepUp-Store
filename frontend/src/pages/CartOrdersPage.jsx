import React, { useEffect, useState } from 'react';
import { Trash2, Package, XCircle, Eye, X, CheckCircle2, MapPin, Search, Clock } from 'lucide-react';
import { apiFetch } from '../api';
import {
  FALLBACK_SHOE_IMG,
  ORDER_STATUS_META,
  ORDER_STEPS,
  formatDeliveryDaysLabel,
  formatDeliveryWindow,
} from '../utils/helpers';

export default function CartOrdersPage({ onCartChange, notify }) {
  const [cart, setCart] = useState({ items: [], subtotal: 0 });
  const [dicts, setDicts] = useState({ payment_methods: [], delivery_methods: [], statuses: [], pickup_points: [] });
  const [orders, setOrders] = useState([]);
  const [orderFilter, setOrderFilter] = useState({ search: '', status_code: '' });
  const [orderDetail, setOrderDetail] = useState(null);
  const [defaultAddress, setDefaultAddress] = useState('');
  const [selectedPvzId, setSelectedPvzId] = useState('');
  const [checkout, setCheckout] = useState({
    payment_method_id: '',
    delivery_method_id: '',
    delivery_address: '',
  });

  const loadOrders = () => {
    const params = new URLSearchParams();
    if (orderFilter.search.trim()) params.append('search', orderFilter.search.trim());
    if (orderFilter.status_code) params.append('status_code', orderFilter.status_code);
    return apiFetch(`/api/orders?${params.toString()}`).then(setOrders);
  };

  const loadAll = async () => {
    try {
      const [c, d, , me] = await Promise.all([
        apiFetch('/api/cart'),
        apiFetch('/api/orders/dictionaries'),
        loadOrders(),
        apiFetch('/api/auth/me'),
      ]);
      setCart(c);
      setDicts(d);
      setDefaultAddress(me.default_address || '');
      const firstPvz = d.pickup_points?.[0];
      if (firstPvz && !selectedPvzId) {
        setSelectedPvzId(String(firstPvz.pickup_point_id));
      }
      setCheckout((prev) => {
        const deliveryMethodId = prev.delivery_method_id || String(d.delivery_methods[0]?.delivery_method_id || '');
        const dm = d.delivery_methods.find((m) => String(m.delivery_method_id) === deliveryMethodId);
        const isPickup = dm?.name?.toLowerCase().includes('пункт');
        return {
          payment_method_id: prev.payment_method_id || String(d.payment_methods[0]?.payment_method_id || ''),
          delivery_method_id: deliveryMethodId,
          delivery_address: prev.delivery_address || (isPickup ? firstPvz?.address || '' : me.default_address || ''),
        };
      });
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    loadOrders().catch((e) => notify(e.message, 'error'));
  }, [orderFilter]);

  const openOrderDetail = async (orderId) => {
    try {
      const detail = await apiFetch(`/api/orders/${orderId}`);
      setOrderDetail(detail);
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const updateQty = async (id, quantity) => {
    try {
      await apiFetch(`/api/cart/${id}`, { method: 'PUT', body: JSON.stringify({ quantity }) });
      loadAll();
      onCartChange?.();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const removeItem = async (id) => {
    try {
      await apiFetch(`/api/cart/${id}`, { method: 'DELETE' });
      loadAll();
      onCartChange?.();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const handleDeliveryMethodChange = (nextMethodId) => {
    const dm = dicts.delivery_methods.find((m) => String(m.delivery_method_id) === String(nextMethodId));
    const isPickup = dm?.name?.toLowerCase().includes('пункт');
    if (isPickup) {
      const pvz =
        dicts.pickup_points?.find((p) => String(p.pickup_point_id) === String(selectedPvzId)) ||
        dicts.pickup_points?.[0];
      if (pvz) setSelectedPvzId(String(pvz.pickup_point_id));
      setCheckout({
        ...checkout,
        delivery_method_id: nextMethodId,
        delivery_address: pvz ? pvz.address : '',
      });
    } else {
      setCheckout({
        ...checkout,
        delivery_method_id: nextMethodId,
        delivery_address: defaultAddress || '',
      });
    }
  };

  const handlePvzSelect = (pvz) => {
    setSelectedPvzId(String(pvz.pickup_point_id));
    setCheckout((prev) => ({ ...prev, delivery_address: pvz.address }));
  };

  const submitOrder = async (e) => {
    e.preventDefault();
    try {
      const ord = await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          payment_method_id: Number(checkout.payment_method_id),
          delivery_method_id: Number(checkout.delivery_method_id),
          delivery_address: checkout.delivery_address,
        }),
      });
      notify(`Заказ #${ord.order_id} успешно оформлен!`);
      loadAll();
      onCartChange?.();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const cancelOrder = async (orderId) => {
    try {
      await apiFetch(`/api/orders/${orderId}/cancel`, { method: 'POST' });
      notify(`Заказ #${orderId} отменен`);
      setOrderDetail(null);
      loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const selectedDelivery = dicts.delivery_methods.find(
    (d) => String(d.delivery_method_id) === String(checkout.delivery_method_id)
  );
  const isPickupMethod = selectedDelivery?.name?.toLowerCase().includes('пункт');
  const selectedPvz = dicts.pickup_points?.find((p) => String(p.pickup_point_id) === String(selectedPvzId));
  const deliveryCost = Number(selectedDelivery?.delivery_cost || 0);
  const etaDaysMin = isPickupMethod && selectedPvz ? selectedPvz.delivery_days_min : selectedDelivery?.estimated_days_min;
  const etaDaysMax = isPickupMethod && selectedPvz ? selectedPvz.delivery_days_max : selectedDelivery?.estimated_days_max;

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-4 sm:p-6 rounded-2xl shadow-sm border space-y-4 h-fit">
          <h2 className="text-xl font-bold">Корзина</h2>
          {cart.items.length === 0 ? (
            <p className="text-sm text-slate-500">Корзина пуста. Выберите обувь в каталоге.</p>
          ) : (
            <>
              <div className="divide-y">
                {cart.items.map((item) => (
                  <div key={item.cart_item_id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={item.image_url || FALLBACK_SHOE_IMG}
                        onError={(e) => { e.currentTarget.src = FALLBACK_SHOE_IMG; }}
                        alt={item.product_name}
                        className="w-12 h-12 rounded-lg object-cover bg-slate-100 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-medium truncate">{item.brand_name} {item.product_name}</div>
                        <div className="text-xs text-slate-500">
                          EU {item.size_eu} · {item.color} · {Number(item.unit_price).toLocaleString('ru-RU')} ₽
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <input
                        type="number"
                        min="1"
                        max={item.stock_quantity}
                        value={item.quantity}
                        onChange={(e) => updateQty(item.cart_item_id, Number(e.target.value))}
                        className="w-16 border rounded-lg px-2 py-1 text-sm text-center"
                      />
                      <span className="font-semibold text-sm sm:w-24 text-right">
                        {Number(item.line_total).toLocaleString('ru-RU')} ₽
                      </span>
                      <button onClick={() => removeItem(item.cart_item_id)} className="text-rose-600 p-1 hover:bg-rose-50 rounded">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={submitOrder} className="border-t pt-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Способ оплаты</label>
                  <select className="w-full border rounded-lg px-3 py-2 text-sm" value={checkout.payment_method_id} onChange={(e) => setCheckout({ ...checkout, payment_method_id: e.target.value })}>
                    {dicts.payment_methods.map((pm) => <option key={pm.payment_method_id} value={pm.payment_method_id}>{pm.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Способ доставки</label>
                  <select className="w-full border rounded-lg px-3 py-2 text-sm" value={checkout.delivery_method_id} onChange={(e) => handleDeliveryMethodChange(e.target.value)}>
                    {dicts.delivery_methods.map((dm) => (
                      <option key={dm.delivery_method_id} value={dm.delivery_method_id}>
                        {dm.name} ({Number(dm.delivery_cost)} ₽ · {formatDeliveryDaysLabel(dm.estimated_days_min, dm.estimated_days_max)})
                      </option>
                    ))}
                  </select>
                </div>

                {isPickupMethod && dicts.pickup_points?.length > 0 ? (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-slate-600">
                      Выберите пункт выдачи (ПВЗ)
                    </label>
                    <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                      {dicts.pickup_points.map((pvz) => {
                        const active = String(selectedPvzId) === String(pvz.pickup_point_id);
                        return (
                          <button
                            type="button"
                            key={pvz.pickup_point_id}
                            onClick={() => handlePvzSelect(pvz)}
                            className={`w-full text-left p-3 rounded-xl border text-xs transition ${
                              active
                                ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                                : 'border-slate-200 hover:border-indigo-300 bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-semibold text-slate-900">{pvz.address}</span>
                              <span className="text-indigo-700 font-medium shrink-0">
                                {formatDeliveryDaysLabel(pvz.delivery_days_min, pvz.delivery_days_max)}
                              </span>
                            </div>
                            <div className="text-slate-500 mt-1">{pvz.city} · {pvz.work_hours}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Адрес доставки (шифруется в БД)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={5}
                      className="w-full border rounded-lg px-3 py-2 text-sm"
                      value={checkout.delivery_address}
                      onChange={(e) => setCheckout({ ...checkout, delivery_address: e.target.value })}
                      placeholder="г. Москва, ул. Примерная, д. 1, кв. 10"
                    />
                  </div>
                )}

                {selectedDelivery && (
                  <div className="bg-indigo-50/70 border border-indigo-100 rounded-xl px-3 py-2.5 text-xs text-indigo-950 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>
                      Примерный срок доставки: <b>{formatDeliveryDaysLabel(etaDaysMin, etaDaysMax)}</b>{' '}
                      (ориентировочно {formatDeliveryWindow(new Date(), etaDaysMin, etaDaysMax)})
                    </span>
                  </div>
                )}

                <div className="flex justify-between items-center pt-2 text-base sm:text-lg font-bold gap-2">
                  <span>Итого с доставкой:</span>
                  <span className="shrink-0">{(Number(cart.subtotal) + deliveryCost).toLocaleString('ru-RU')} ₽</span>
                </div>
                <button className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 rounded-xl font-medium">
                  Оформить заказ
                </button>
              </form>
            </>
          )}
        </div>

        <div className="bg-white p-4 sm:p-6 rounded-2xl shadow-sm border space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Package className="w-5 h-5 text-indigo-600" /> Мои заказы ({orders.length})
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Поиск: кроссовки, бренд, модель или № заказа..."
                className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm"
                value={orderFilter.search}
                onChange={(e) => setOrderFilter({ ...orderFilter, search: e.target.value })}
              />
            </div>
            <select
              className="border rounded-lg px-3 py-2 text-sm"
              value={orderFilter.status_code}
              onChange={(e) => setOrderFilter({ ...orderFilter, status_code: e.target.value })}
            >
              <option value="">Все статусы</option>
              {(dicts.statuses || []).map((s) => (
                <option key={s.status_code} value={s.status_code}>{s.status_name}</option>
              ))}
            </select>
          </div>

          {orders.length === 0 ? (
            <div className="border rounded-xl p-8 text-center text-sm text-slate-500">
              Заказы не найдены.
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((o) => {
                const meta = ORDER_STATUS_META[o.status_code] || { label: o.status_name, badge: 'bg-slate-100', step: -1 };
                const isActiveDelivery = !['delivered', 'cancelled', 'returned'].includes(o.status_code);
                return (
                  <div key={o.order_id} className="border rounded-xl p-3.5 sm:p-4 text-sm space-y-3 hover:border-indigo-200 transition">
                    <div className="flex flex-wrap justify-between items-start sm:items-center gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-base">Заказ #{o.order_id}</span>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${meta.badge}`}>
                          {o.status_name}
                        </span>
                        {o.is_paid && (
                          <span className="text-[11px] bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full font-medium">
                            Оплачен
                          </span>
                        )}
                      </div>
                      <button
                        onClick={() => openOrderDetail(o.order_id)}
                        className="text-indigo-600 hover:text-indigo-800 text-xs font-medium flex items-center gap-1 shrink-0"
                      >
                        <Eye className="w-4 h-4" /> Подробнее
                      </button>
                    </div>

                    {meta.step >= 0 && (
                      <div className="grid grid-cols-4 gap-1 pt-1">
                        {ORDER_STEPS.map((st, idx) => {
                          const done = idx <= meta.step;
                          return (
                            <div key={st.code} className="space-y-1">
                              <div className={`h-1.5 rounded-full ${done ? 'bg-indigo-600' : 'bg-slate-200'}`} />
                              <div className={`text-[10px] truncate ${done ? 'text-indigo-700 font-medium' : 'text-slate-400'}`}>
                                {st.label}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {o.items?.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {o.items.map((it) => (
                          <div
                            key={it.order_item_id}
                            onClick={() => openOrderDetail(o.order_id)}
                            className="flex items-center gap-2.5 p-2 rounded-lg bg-slate-50 border border-slate-100 hover:border-indigo-200 cursor-pointer transition"
                          >
                            <img
                              src={it.image_url || FALLBACK_SHOE_IMG}
                              onError={(e) => { e.currentTarget.src = FALLBACK_SHOE_IMG; }}
                              alt={it.product_name}
                              className="w-12 h-12 rounded-md object-cover bg-slate-200 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {it.brand_name} {it.product_name}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {it.category_name} · EU {it.size_eu} · {it.color}
                              </div>
                              <div className="text-[11px] font-medium text-slate-700 mt-0.5">
                                {it.quantity} шт. × {Number(it.unit_price).toLocaleString('ru-RU')} ₽
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="text-slate-500 text-xs space-y-1">
                      <div>
                        {new Date(o.created_at).toLocaleString('ru-RU')} · {o.delivery_method} · {o.payment_method}
                      </div>
                      {isActiveDelivery && (
                        <div className="text-indigo-700 font-medium flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Примерная доставка: {formatDeliveryWindow(o.created_at, o.estimated_days_min, o.estimated_days_max)}{' '}
                            ({formatDeliveryDaysLabel(o.estimated_days_min, o.estimated_days_max)})
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap justify-between items-center gap-2 pt-1 border-t">
                      <span className="font-semibold">
                        {Number(o.total_amount).toLocaleString('ru-RU')} ₽ ({o.total_pairs} пар)
                      </span>
                      {['new', 'confirmed'].includes(o.status_code) && (
                        <button
                          onClick={() => cancelOrder(o.order_id)}
                          className="text-rose-600 hover:text-rose-800 text-xs flex items-center gap-1"
                        >
                          <XCircle className="w-4 h-4" /> Отменить
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {orderDetail && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 !mt-0"
          onClick={(e) => { if (e.target === e.currentTarget) setOrderDetail(null); }}
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <div className="flex justify-between items-start gap-3">
              <div>
                <h3 className="text-xl font-bold">Заказ #{orderDetail.order_id}</h3>
                <p className="text-xs text-slate-500">
                  от {new Date(orderDetail.created_at).toLocaleString('ru-RU')} · {orderDetail.status_name}
                </p>
              </div>
              <button onClick={() => setOrderDetail(null)} className="p-1 hover:bg-slate-100 rounded-lg shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl text-sm space-y-1.5">
              <div className="flex items-start gap-1.5 text-slate-700">
                <MapPin className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <span className="break-words"><b>Адрес:</b> {orderDetail.delivery_address}</span>
              </div>
              <div className="text-xs text-slate-500">
                Доставка: {orderDetail.delivery_method} ({Number(orderDetail.delivery_cost)} ₽) · Оплата: {orderDetail.payment_method}
                {orderDetail.is_paid && <span className="ml-2 text-emerald-600 font-medium inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Оплачен</span>}
              </div>
              {!['delivered', 'cancelled', 'returned'].includes(orderDetail.status_code) && (
                <div className="text-xs text-indigo-700 font-medium flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Примерный срок доставки: {formatDeliveryWindow(orderDetail.created_at, orderDetail.estimated_days_min, orderDetail.estimated_days_max)}{' '}
                    ({formatDeliveryDaysLabel(orderDetail.estimated_days_min, orderDetail.estimated_days_max)})
                  </span>
                </div>
              )}
            </div>

            <div className="divide-y border rounded-xl">
              {orderDetail.items.map((it) => (
                <div key={it.order_item_id} className="p-3 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 text-sm">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={it.image_url || FALLBACK_SHOE_IMG}
                      onError={(e) => { e.currentTarget.src = FALLBACK_SHOE_IMG; }}
                      alt={it.product_name}
                      className="w-12 h-12 rounded-lg object-cover bg-slate-100 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-medium truncate">{it.brand_name} {it.product_name}</div>
                      <div className="text-xs text-slate-500">
                        {it.category_name} · EU {it.size_eu} · {it.color} · SKU: {it.sku}
                        {it.returned_qty > 0 && <span className="ml-2 text-purple-600 font-medium">(Возвращено: {it.returned_qty})</span>}
                      </div>
                    </div>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <div className="font-semibold">{(Number(it.unit_price) * it.quantity).toLocaleString('ru-RU')} ₽</div>
                    <div className="text-xs text-slate-400">{it.quantity} × {Number(it.unit_price).toLocaleString('ru-RU')} ₽</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-between items-center pt-2 font-bold text-lg">
              <span>Итого:</span>
              <span>{Number(orderDetail.total_amount).toLocaleString('ru-RU')} ₽</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
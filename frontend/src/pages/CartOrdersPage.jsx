import React, { useEffect, useState } from 'react';
import { Trash2, Package, XCircle, Eye, X, CheckCircle2, MapPin } from 'lucide-react';
import { apiFetch } from '../api';
import { ORDER_STATUS_META, ORDER_STEPS } from '../utils/helpers';

export default function CartOrdersPage({ onCartChange, notify }) {
  const [cart, setCart] = useState({ items: [], subtotal: 0 });
  const [dicts, setDicts] = useState({ payment_methods: [], delivery_methods: [] });
  const [orders, setOrders] = useState([]);
  const [orderDetail, setOrderDetail] = useState(null);
  const [checkout, setCheckout] = useState({
    payment_method_id: '',
    delivery_method_id: '',
    delivery_address: '',
  });

  const loadAll = async () => {
    try {
      const [c, d, o, me] = await Promise.all([
        apiFetch('/api/cart'),
        apiFetch('/api/orders/dictionaries'),
        apiFetch('/api/orders'),
        apiFetch('/api/auth/me'),
      ]);
      setCart(c);
      setDicts(d);
      setOrders(o);
      setCheckout((prev) => ({
        payment_method_id: prev.payment_method_id || String(d.payment_methods[0]?.payment_method_id || ''),
        delivery_method_id: prev.delivery_method_id || String(d.delivery_methods[0]?.delivery_method_id || ''),
        delivery_address: prev.delivery_address || me.default_address || '',
      }));
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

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
  const deliveryCost = Number(selectedDelivery?.delivery_cost || 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white p-6 rounded-2xl shadow-sm border space-y-4 h-fit">
        <h2 className="text-xl font-bold">Корзина</h2>
        {cart.items.length === 0 ? (
          <p className="text-sm text-slate-500">Корзина пуста. Выберите обувь в каталоге.</p>
        ) : (
          <>
            <div className="divide-y">
              {cart.items.map((item) => (
                <div key={item.cart_item_id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium">{item.brand_name} {item.product_name}</div>
                    <div className="text-xs text-slate-500">
                      EU {item.size_eu} · {item.color} · {Number(item.unit_price).toLocaleString('ru-RU')} ₽
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      max={item.stock_quantity}
                      value={item.quantity}
                      onChange={(e) => updateQty(item.cart_item_id, Number(e.target.value))}
                      className="w-16 border rounded-lg px-2 py-1 text-sm text-center"
                    />
                    <span className="font-semibold text-sm w-24 text-right">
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
                <select className="w-full border rounded-lg px-3 py-2 text-sm" value={checkout.delivery_method_id} onChange={(e) => setCheckout({ ...checkout, delivery_method_id: e.target.value })}>
                  {dicts.delivery_methods.map((dm) => (
                    <option key={dm.delivery_method_id} value={dm.delivery_method_id}>
                      {dm.name} ({Number(dm.delivery_cost)} ₽)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Адрес доставки или пункт выдачи (шифруется в БД)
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
              <div className="flex justify-between items-center pt-2 text-lg font-bold">
                <span>Итого с доставкой:</span>
                <span>{(Number(cart.subtotal) + deliveryCost).toLocaleString('ru-RU')} ₽</span>
              </div>
              <button className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 rounded-xl font-medium">
                Оформить заказ
              </button>
            </form>
          </>
        )}
      </div>

      <div className="bg-white p-6 rounded-2xl shadow-sm border space-y-4">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Package className="w-5 h-5 text-indigo-600" /> Мои заказы ({orders.length})
        </h2>
        <div className="space-y-4">
          {orders.map((o) => {
            const meta = ORDER_STATUS_META[o.status_code] || { label: o.status_name, badge: 'bg-slate-100', step: -1 };
            return (
              <div key={o.order_id} className="border rounded-xl p-4 text-sm space-y-3 hover:border-indigo-200 transition">
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-2">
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
                    className="text-indigo-600 hover:text-indigo-800 text-xs font-medium flex items-center gap-1"
                  >
                    <Eye className="w-4 h-4" /> Состав
                  </button>
                </div>

                {meta.step >= 0 && (
                  <div className="grid grid-cols-4 gap-1 pt-1">
                    {ORDER_STEPS.map((st, idx) => {
                      const done = idx <= meta.step;
                      return (
                        <div key={st.code} className="space-y-1">
                          <div className={`h-1.5 rounded-full ${done ? 'bg-indigo-600' : 'bg-slate-200'}`} />
                          <div className={`text-[10px] ${done ? 'text-indigo-700 font-medium' : 'text-slate-400'}`}>
                            {st.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="text-slate-500 text-xs">
                  {new Date(o.created_at).toLocaleString('ru-RU')} · {o.delivery_method} · {o.payment_method}
                </div>
                <div className="flex justify-between items-center pt-1 border-t">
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
      </div>

      {orderDetail && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-xl font-bold">Заказ #{orderDetail.order_id}</h3>
                <p className="text-xs text-slate-500">
                  от {new Date(orderDetail.created_at).toLocaleString('ru-RU')} · {orderDetail.status_name}
                </p>
              </div>
              <button onClick={() => setOrderDetail(null)} className="p-1 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl text-sm space-y-1">
              <div className="flex items-center gap-1.5 text-slate-700">
                <MapPin className="w-4 h-4 text-indigo-600" />
                <span><b>Адрес:</b> {orderDetail.delivery_address}</span>
              </div>
              <div className="text-xs text-slate-500">
                Доставка: {orderDetail.delivery_method} ({Number(orderDetail.delivery_cost)} ₽) · Оплата: {orderDetail.payment_method}
                {orderDetail.is_paid && <span className="ml-2 text-emerald-600 font-medium inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Оплачен</span>}
              </div>
            </div>

            <div className="divide-y border rounded-xl">
              {orderDetail.items.map((it) => (
                <div key={it.order_item_id} className="p-3 flex justify-between items-center text-sm">
                  <div>
                    <div className="font-medium">{it.brand_name} {it.product_name}</div>
                    <div className="text-xs text-slate-500">
                      EU {it.size_eu} · {it.color} · SKU: {it.sku}
                      {it.returned_qty > 0 && <span className="ml-2 text-purple-600 font-medium">(Возвращено: {it.returned_qty})</span>}
                    </div>
                  </div>
                  <div className="text-right">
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
    </div>
  );
}
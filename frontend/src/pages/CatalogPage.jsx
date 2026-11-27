import React, { useEffect, useState } from 'react';
import { Search, Star, ShoppingCart, X, Sparkles, SlidersHorizontal, Truck } from 'lucide-react';
import { apiFetch } from '../api';
import { FALLBACK_SHOE_IMG } from '../utils/helpers';

const GENDER_LABELS = { men: 'Мужская', women: 'Женская', unisex: 'Унисекс', kids: 'Детская' };
const SEASON_LABELS = { winter: 'Зима', summer: 'Лето', demi: 'Демисезон', all: 'Всесезонная' };

export default function CatalogPage({ user, onCartChange, notify }) {
  const [products, setProducts] = useState([]);
  const [filters, setFilters] = useState({ categories: [], brands: [], sizes: [] });
  const [query, setQuery] = useState({
    search: '', category_id: '', brand_id: '', gender: '', season: '',
    size_eu: '', min_price: '', max_price: '', only_in_stock: false, sort_by: 'newest',
  });
  const [selected, setSelected] = useState(null);
  const [selectedVariant, setSelectedVariant] = useState('');
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: '' });

  useEffect(() => {
    apiFetch('/api/catalog/filters').then(setFilters).catch((e) => notify(e.message, 'error'));
  }, []);

  const loadProducts = () => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
      if (v !== '' && v !== false) params.append(k, v);
    });
    apiFetch(`/api/catalog/products?${params.toString()}`)
      .then(setProducts)
      .catch((e) => notify(e.message, 'error'));
  };

  useEffect(() => {
    loadProducts();
  }, [query]);

  const openProduct = async (productId) => {
    try {
      const detail = await apiFetch(`/api/catalog/products/${productId}`);
      setSelected(detail);
      const firstInStock = detail.variants.find((v) => v.stock_quantity > 0);
      setSelectedVariant(firstInStock ? String(firstInStock.variant_id) : '');
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const addToCart = async () => {
    if (!user) return notify('Войдите в аккаунт, чтобы добавить товар в корзину', 'error');
    if (!selectedVariant) return notify('Выберите доступный размер', 'error');
    try {
      await apiFetch('/api/cart', {
        method: 'POST',
        body: JSON.stringify({ variant_id: Number(selectedVariant), quantity: 1 }),
      });
      notify('Товар добавлен в корзину');
      onCartChange?.();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const submitReview = async (e) => {
    e.preventDefault();
    if (!user) return notify('Войдите, чтобы оставить отзыв', 'error');
    try {
      await apiFetch(`/api/catalog/products/${selected.product_id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating: Number(reviewForm.rating), comment: reviewForm.comment }),
      });
      notify('Отзыв сохранен');
      setReviewForm({ rating: 5, comment: '' });
      openProduct(selected.product_id);
      loadProducts();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <>
      <div className="space-y-6">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 sm:p-8 shadow-md">
          <div className="max-w-2xl space-y-2 relative z-10">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium bg-white/10 px-3 py-1 rounded-full text-indigo-200">
              <Sparkles className="w-3.5 h-3.5 shrink-0" /> Новая коллекция и сезонные скидки до 20%
            </div>
            <h1 className="text-xl sm:text-3xl font-bold tracking-tight">
              StepUp — оригинальная обувь для любого сезона
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              Актуальные остатки по размерам в реальном времени, быстрая курьерская доставка и удобное отслеживание заказов.
            </p>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <SlidersHorizontal className="w-3.5 h-3.5" /> Поиск и фильтры ({products.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
            <div className="sm:col-span-2 relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Название, бренд, материал..."
                className="w-full pl-9 pr-3 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                value={query.search}
                onChange={(e) => setQuery({ ...query, search: e.target.value })}
              />
            </div>
            <select className="border rounded-lg px-3 py-2 text-sm w-full" value={query.category_id} onChange={(e) => setQuery({ ...query, category_id: e.target.value })}>
              <option value="">Все категории</option>
              {filters.categories.map((c) => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
            </select>
            <select className="border rounded-lg px-3 py-2 text-sm w-full" value={query.brand_id} onChange={(e) => setQuery({ ...query, brand_id: e.target.value })}>
              <option value="">Все бренды</option>
              {filters.brands.map((b) => <option key={b.brand_id} value={b.brand_id}>{b.name}</option>)}
            </select>
            <select className="border rounded-lg px-3 py-2 text-sm w-full" value={query.size_eu} onChange={(e) => setQuery({ ...query, size_eu: e.target.value })}>
              <option value="">Любой размер</option>
              {filters.sizes.map((s) => <option key={s} value={s}>EU {s}</option>)}
            </select>
            <select className="border rounded-lg px-3 py-2 text-sm w-full" value={query.sort_by} onChange={(e) => setQuery({ ...query, sort_by: e.target.value })}>
              <option value="newest">Сначала новые</option>
              <option value="price_asc">Цена: по возрастанию</option>
              <option value="price_desc">Цена: по убыванию</option>
              <option value="rating_desc">По рейтингу</option>
              <option value="name_asc">По названию (А–Я)</option>
            </select>

            <select className="border rounded-lg px-3 py-2 text-sm w-full" value={query.gender} onChange={(e) => setQuery({ ...query, gender: e.target.value })}>
              <option value="">Пол: любой</option>
              <option value="men">Мужская</option>
              <option value="women">Женская</option>
              <option value="unisex">Унисекс</option>
              <option value="kids">Детская</option>
            </select>
            <select className="border rounded-lg px-3 py-2 text-sm w-full" value={query.season} onChange={(e) => setQuery({ ...query, season: e.target.value })}>
              <option value="">Сезон: любой</option>
              <option value="winter">Зима</option>
              <option value="summer">Лето</option>
              <option value="demi">Демисезон</option>
              <option value="all">Всесезонная</option>
            </select>
            <input type="number" placeholder="Цена от" className="border rounded-lg px-3 py-2 text-sm w-full" value={query.min_price} onChange={(e) => setQuery({ ...query, min_price: e.target.value })} />
            <input type="number" placeholder="Цена до" className="border rounded-lg px-3 py-2 text-sm w-full" value={query.max_price} onChange={(e) => setQuery({ ...query, max_price: e.target.value })} />
            <label className="flex items-center gap-2 text-sm px-2 cursor-pointer">
              <input type="checkbox" checked={query.only_in_stock} onChange={(e) => setQuery({ ...query, only_in_stock: e.target.checked })} />
              Только в наличии
            </label>
            <button
              onClick={() => setQuery({ search: '', category_id: '', brand_id: '', gender: '', season: '', size_eu: '', min_price: '', max_price: '', only_in_stock: false, sort_by: 'newest' })}
              className="text-sm text-slate-600 hover:bg-slate-100 border rounded-lg px-3 py-2 w-full"
            >
              Сбросить
            </button>
          </div>
        </div>

        {products.length === 0 ? (
          <div className="bg-white rounded-xl border p-12 text-center text-slate-500 text-sm">
            По заданным фильтрам модели не найдены.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {products.map((p) => (
              <div
                key={p.product_id}
                onClick={() => openProduct(p.product_id)}
                className="group bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden hover:shadow-lg hover:-translate-y-0.5 transition cursor-pointer flex flex-col"
              >
                <div className="relative h-48 bg-slate-100 overflow-hidden">
                  <img
                    src={p.image_url || FALLBACK_SHOE_IMG}
                    onError={(e) => { e.currentTarget.src = FALLBACK_SHOE_IMG; }}
                    alt={p.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                  {Number(p.discount_percent) > 0 && (
                    <span className="absolute top-2.5 left-2.5 bg-rose-600 text-white text-xs font-bold px-2.5 py-1 rounded-full shadow">
                      -{Number(p.discount_percent)}%
                    </span>
                  )}
                  <span className="absolute top-2.5 right-2.5 bg-white/90 backdrop-blur text-slate-700 text-[11px] font-medium px-2 py-0.5 rounded-full">
                    {SEASON_LABELS[p.season] || p.season}
                  </span>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-indigo-600 font-medium">{p.brand_name} · {p.category_name}</div>
                    <h3 className="font-semibold text-slate-900 mt-1 line-clamp-1">{p.name}</h3>
                    <div className="flex items-center gap-1 text-xs text-amber-500 mt-1.5">
                      <Star className="w-3.5 h-3.5 fill-amber-400" />
                      <span className="font-medium">{Number(p.avg_rating).toFixed(1)}</span>
                      <span className="text-slate-400">({p.reviews_count})</span>
                    </div>
                    {p.available_sizes?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {p.available_sizes.slice(0, 5).map((sz) => (
                          <span key={sz} className="text-[11px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                            {sz}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="mt-3 pt-3 border-t flex items-center justify-between gap-2">
                    <div>
                      <span className="text-lg font-bold text-slate-900">
                        {Number(p.effective_price).toLocaleString('ru-RU')} ₽
                      </span>
                      {Number(p.discount_percent) > 0 && (
                        <span className="text-xs text-slate-400 line-through ml-1.5">
                          {Number(p.base_price).toLocaleString('ru-RU')} ₽
                        </span>
                      )}
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${p.total_stock > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {p.total_stock > 0 ? `${p.total_stock} шт.` : 'Нет'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 !mt-0"
          onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}
        >
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-5 shadow-2xl">
            <div className="flex justify-between items-start gap-3">
              <div className="min-w-0">
                <div className="text-sm text-indigo-600 font-medium">{selected.brand_name} · {selected.category_name}</div>
                <h2 className="text-xl sm:text-2xl font-bold break-words">{selected.name}</h2>
              </div>
              <button onClick={() => setSelected(null)} className="p-1.5 hover:bg-slate-100 rounded-lg shrink-0">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
              <img
                src={selected.image_url || FALLBACK_SHOE_IMG}
                onError={(e) => { e.currentTarget.src = FALLBACK_SHOE_IMG; }}
                alt={selected.name}
                className="w-full h-52 sm:h-64 object-cover rounded-xl bg-slate-100"
              />
              <div className="space-y-3">
                <p className="text-sm text-slate-600">{selected.description || 'Описание модели отсутствует.'}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl">
                  <div>Материал: <b>{selected.material}</b></div>
                  <div>Сезон: <b>{SEASON_LABELS[selected.season] || selected.season}</b></div>
                  <div>Пол: <b>{GENDER_LABELS[selected.gender] || selected.gender}</b></div>
                  <div>Страна: <b>{selected.brand_country || '—'}</b></div>
                </div>
                <div className="text-2xl font-bold text-slate-900">
                  {Number(selected.effective_price).toLocaleString('ru-RU')} ₽
                  {Number(selected.discount_percent) > 0 && (
                    <span className="text-sm text-slate-400 line-through ml-2">
                      {Number(selected.base_price).toLocaleString('ru-RU')} ₽
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-600 bg-indigo-50/70 px-3 py-2 rounded-lg">
                  <Truck className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>Доставка курьером 1–2 дня · в пункты выдачи от 1 дня</span>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">Выберите размер и цвет:</label>
                  <select
                    className="w-full border rounded-lg px-3 py-2 text-sm"
                    value={selectedVariant}
                    onChange={(e) => setSelectedVariant(e.target.value)}
                  >
                    <option value="">-- Выберите вариант --</option>
                    {selected.variants.map((v) => (
                      <option key={v.variant_id} value={v.variant_id} disabled={v.stock_quantity === 0}>
                        EU {v.size_eu} — {v.color} (остаток: {v.stock_quantity}, SKU: {v.sku})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={addToCart}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 rounded-xl font-medium flex items-center justify-center gap-2"
                >
                  <ShoppingCart className="w-4 h-4" /> Добавить в корзину
                </button>
              </div>
            </div>

            <div className="border-t pt-4 space-y-4">
              <h3 className="font-semibold">Отзывы покупателей ({selected.reviews.length})</h3>
              {user && (
                <form onSubmit={submitReview} className="flex flex-col sm:flex-row gap-2">
                  <select className="border rounded-lg px-3 py-2 text-sm" value={reviewForm.rating} onChange={(e) => setReviewForm({ ...reviewForm, rating: e.target.value })}>
                    {[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r} ★</option>)}
                  </select>
                  <input type="text" placeholder="Ваш отзыв о модели..." className="flex-1 border rounded-lg px-3 py-2 text-sm" value={reviewForm.comment} onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })} />
                  <button className="bg-slate-900 text-white px-4 py-2 rounded-lg text-sm">Отправить</button>
                </form>
              )}
              <div className="space-y-2">
                {selected.reviews.map((rev) => (
                  <div key={rev.review_id} className="bg-slate-50 p-3 rounded-xl text-sm">
                    <div className="flex justify-between gap-2 flex-wrap">
                      <span className="font-medium">{rev.author_name}</span>
                      <span className="text-amber-500">{'★'.repeat(rev.rating)}</span>
                    </div>
                    <p className="text-slate-600 mt-1">{rev.comment}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
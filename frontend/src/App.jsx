import React, { useEffect, useState } from 'react';
import { ShoppingBag, ShoppingCart, BarChart3, Shield, Briefcase, User, LogOut, LogIn, Menu, X } from 'lucide-react';
import { apiFetch, clearAuth, getStoredUser, setAuth } from './api';
import CatalogPage from './pages/CatalogPage';
import CartOrdersPage from './pages/CartOrdersPage';
import ManagerPage from './pages/ManagerPage';
import AnalyticsPage from './pages/AnalyticsPage';
import AdminPage from './pages/AdminPage';
import ProfilePage from './pages/ProfilePage';

export default function App() {
  const [user, setUser] = useState(getStoredUser());
  const [page, setPage] = useState('catalog');
  const [cartCount, setCartCount] = useState(0);
  const [toast, setToast] = useState(null);
  const [authModal, setAuthModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isRegister, setIsRegister] = useState(false);
  const [authForm, setAuthForm] = useState({ email: '', password: '', first_name: '', last_name: '' });

  const navigate = (nextPage) => {
    setPage(nextPage);
    setMobileMenuOpen(false);
  };

  const notify = (text, type = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3500);
  };

  const refreshCart = () => {
    if (!getStoredUser()) return setCartCount(0);
    apiFetch('/api/cart')
      .then((c) => setCartCount(c.items.reduce((acc, i) => acc + i.quantity, 0)))
      .catch(() => {});
  };

  useEffect(() => {
    refreshCart();
  }, [user]);

  const handleAuth = async (e) => {
    e.preventDefault();
    try {
      const path = isRegister ? '/api/auth/register' : '/api/auth/login';
      const body = isRegister
        ? authForm
        : { email: authForm.email, password: authForm.password };
      const res = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
      setAuth(res.access_token, res.user);
      setUser(res.user);
      setAuthModal(false);
      notify(`Добро пожаловать, ${res.user.first_name}!`);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const quickLogin = async (email, password) => {
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuth(res.access_token, res.user);
      setUser(res.user);
      setAuthModal(false);
      notify(`Вход выполнен: ${res.user.role_name}`);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearAuth();
    setUser(null);
    setPage('catalog');
    setCartCount(0);
    notify('Вы вышли из системы');
  };

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden">
      <header className="bg-white border-b sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div onClick={() => navigate('catalog')} className="flex items-center gap-2 font-bold text-base sm:text-lg cursor-pointer shrink-0">
            <ShoppingBag className="w-6 h-6 text-indigo-600 shrink-0" />
            <span className="whitespace-nowrap">StepUp Store</span>
          </div>

          <nav className="hidden md:flex items-center gap-1 lg:gap-2 text-sm">
            <button onClick={() => navigate('catalog')} className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${page === 'catalog' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'hover:bg-slate-100'}`}>
              Каталог
            </button>
            {user && (
              <button onClick={() => navigate('cart')} className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 whitespace-nowrap ${page === 'cart' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'hover:bg-slate-100'}`}>
                <ShoppingCart className="w-4 h-4 shrink-0" /> Корзина {cartCount > 0 && <span className="bg-indigo-600 text-white text-xs px-1.5 rounded-full">{cartCount}</span>}
              </button>
            )}
            {user && ['manager', 'admin'].includes(user.role_name) && (
              <>
                <button onClick={() => navigate('manager')} className={`px-3 py-1.5 rounded-lg flex items-center gap-1 whitespace-nowrap ${page === 'manager' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'hover:bg-slate-100'}`}>
                  <Briefcase className="w-4 h-4 shrink-0" /> Менеджер
                </button>
                <button onClick={() => navigate('analytics')} className={`px-3 py-1.5 rounded-lg flex items-center gap-1 whitespace-nowrap ${page === 'analytics' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'hover:bg-slate-100'}`}>
                  <BarChart3 className="w-4 h-4 shrink-0" /> Аналитика
                </button>
              </>
            )}
            {user?.role_name === 'admin' && (
              <button onClick={() => navigate('admin')} className={`px-3 py-1.5 rounded-lg flex items-center gap-1 whitespace-nowrap ${page === 'admin' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'hover:bg-slate-100'}`}>
                <Shield className="w-4 h-4 shrink-0" /> Админ
              </button>
            )}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {user ? (
              <>
                <button onClick={() => navigate('profile')} className={`text-sm flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg ${page === 'profile' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'hover:bg-slate-100'}`}>
                  <User className="w-4 h-4 shrink-0" />
                  <span className="max-w-[90px] sm:max-w-none truncate">{user.first_name}</span>
                </button>
                <button onClick={logout} className="p-2 text-slate-500 hover:text-rose-600" title="Выйти">
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <button onClick={() => setAuthModal(true)} className="bg-indigo-600 text-white px-3 sm:px-4 py-1.5 rounded-lg text-sm flex items-center gap-1.5 whitespace-nowrap">
                <LogIn className="w-4 h-4" /> Войти
              </button>
            )}

            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 relative"
              aria-label="Открыть меню"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              {!mobileMenuOpen && user && cartCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 bg-indigo-600 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t bg-white px-4 py-3 space-y-1 text-sm">
            <button onClick={() => navigate('catalog')} className={`w-full text-left px-3 py-2 rounded-lg ${page === 'catalog' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'hover:bg-slate-100'}`}>
              Каталог
            </button>
            {user && (
              <button onClick={() => navigate('cart')} className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between ${page === 'cart' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'hover:bg-slate-100'}`}>
                <span className="flex items-center gap-2"><ShoppingCart className="w-4 h-4" /> Корзина и заказы</span>
                {cartCount > 0 && <span className="bg-indigo-600 text-white text-xs px-2 py-0.5 rounded-full">{cartCount}</span>}
              </button>
            )}
            {user && ['manager', 'admin'].includes(user.role_name) && (
              <>
                <button onClick={() => navigate('manager')} className={`w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 ${page === 'manager' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'hover:bg-slate-100'}`}>
                  <Briefcase className="w-4 h-4" /> Менеджер
                </button>
                <button onClick={() => navigate('analytics')} className={`w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 ${page === 'analytics' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'hover:bg-slate-100'}`}>
                  <BarChart3 className="w-4 h-4" /> Аналитика
                </button>
              </>
            )}
            {user?.role_name === 'admin' && (
              <button onClick={() => navigate('admin')} className={`w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 ${page === 'admin' ? 'bg-indigo-50 text-indigo-700 font-medium' : 'hover:bg-slate-100'}`}>
                <Shield className="w-4 h-4" /> Админ
              </button>
            )}
          </div>
        )}
      </header>

      <main className="max-w-7xl w-full mx-auto px-3 sm:px-4 py-4 sm:py-6 flex-1 min-w-0">
        {page === 'catalog' && <CatalogPage user={user} onCartChange={refreshCart} notify={notify} />}
        {page === 'cart' && user && <CartOrdersPage onCartChange={refreshCart} notify={notify} />}
        {page === 'manager' && ['manager', 'admin'].includes(user?.role_name) && <ManagerPage notify={notify} />}
        {page === 'analytics' && ['manager', 'admin'].includes(user?.role_name) && <AnalyticsPage notify={notify} />}
        {page === 'admin' && user?.role_name === 'admin' && <AdminPage notify={notify} />}
        {page === 'profile' && user && <ProfilePage notify={notify} onUserUpdate={setUser} />}
      </main>

      {toast && (
        <div className={`fixed bottom-4 right-4 left-4 sm:left-auto px-4 py-3 rounded-xl shadow-lg text-sm text-white z-[60] ${toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'}`}>
          {toast.text}
        </div>
      )}

      {authModal && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 !mt-0"
          onClick={(e) => { if (e.target === e.currentTarget) setAuthModal(false); }}
        >
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <h2 className="text-xl font-bold">{isRegister ? 'Регистрация' : 'Вход в систему'}</h2>
            <form onSubmit={handleAuth} className="space-y-3">
              {isRegister && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input required placeholder="Имя" className="border rounded-lg px-3 py-2 text-sm" value={authForm.first_name} onChange={(e) => setAuthForm({ ...authForm, first_name: e.target.value })} />
                  <input required placeholder="Фамилия" className="border rounded-lg px-3 py-2 text-sm" value={authForm.last_name} onChange={(e) => setAuthForm({ ...authForm, last_name: e.target.value })} />
                </div>
              )}
              <input required type="email" placeholder="Email" className="w-full border rounded-lg px-3 py-2 text-sm" value={authForm.email} onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })} />
              <input required type="password" placeholder="Пароль" className="w-full border rounded-lg px-3 py-2 text-sm" value={authForm.password} onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} />
              <button className="w-full bg-indigo-600 text-white py-2 rounded-lg font-medium text-sm">
                {isRegister ? 'Зарегистрироваться' : 'Войти'}
              </button>
            </form>

            <div className="border-t pt-3 space-y-2">
              <div className="text-xs text-slate-500">Быстрый демо-вход для защиты:</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <button onClick={() => quickLogin('ivan@example.com', 'Customer123!')} className="border rounded-lg py-1.5 hover:bg-slate-50">Покупатель</button>
                <button onClick={() => quickLogin('manager@shoestore.ru', 'Manager123!')} className="border rounded-lg py-1.5 hover:bg-slate-50">Менеджер</button>
                <button onClick={() => quickLogin('admin@shoestore.ru', 'Admin123!')} className="border rounded-lg py-1.5 hover:bg-slate-50">Админ</button>
              </div>
            </div>

            <div className="flex justify-between text-xs text-slate-500 pt-1">
              <button onClick={() => setIsRegister(!isRegister)} className="text-indigo-600 hover:underline">
                {isRegister ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Регистрация'}
              </button>
              <button onClick={() => setAuthModal(false)}>Закрыть</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
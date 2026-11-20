import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api';

export default function ProfilePage({ notify }) {
  const [profile, setProfile] = useState({
    first_name: '', last_name: '', middle_name: '', phone: '', default_address: '', email: '', role_name: '',
  });
  const [pwd, setPwd] = useState({ old_password: '', new_password: '' });

  useEffect(() => {
    apiFetch('/api/auth/me')
      .then((d) => setProfile({ ...d, middle_name: d.middle_name || '', phone: d.phone || '', default_address: d.default_address || '' }))
      .catch((e) => notify(e.message, 'error'));
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/me', {
        method: 'PUT',
        body: JSON.stringify({
          first_name: profile.first_name,
          last_name: profile.last_name,
          middle_name: profile.middle_name || null,
          phone: profile.phone || null,
          default_address: profile.default_address || null,
        }),
      });
      notify('Профиль обновлен');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const changePwd = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/password', { method: 'PUT', body: JSON.stringify(pwd) });
      notify('Пароль изменен');
      setPwd({ old_password: '', new_password: '' });
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <form onSubmit={saveProfile} className="bg-white p-6 rounded-xl border space-y-3">
        <h2 className="text-lg font-bold">Редактировать профиль</h2>
        <div className="text-xs text-slate-500">{profile.email} · роль: <b>{profile.role_name}</b></div>
        <input required placeholder="Фамилия" className="w-full border rounded-lg px-3 py-2 text-sm" value={profile.last_name} onChange={(e) => setProfile({ ...profile, last_name: e.target.value })} />
        <input required placeholder="Имя" className="w-full border rounded-lg px-3 py-2 text-sm" value={profile.first_name} onChange={(e) => setProfile({ ...profile, first_name: e.target.value })} />
        <input placeholder="Отчество" className="w-full border rounded-lg px-3 py-2 text-sm" value={profile.middle_name} onChange={(e) => setProfile({ ...profile, middle_name: e.target.value })} />
        <input placeholder="Телефон (шифруется в БД)" className="w-full border rounded-lg px-3 py-2 text-sm" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
        <input placeholder="Адрес доставки (шифруется в БД)" className="w-full border rounded-lg px-3 py-2 text-sm" value={profile.default_address} onChange={(e) => setProfile({ ...profile, default_address: e.target.value })} />
        <button className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium">Сохранить</button>
      </form>

      <form onSubmit={changePwd} className="bg-white p-6 rounded-xl border space-y-3 h-fit">
        <h2 className="text-lg font-bold">Изменить пароль</h2>
        <input required type="password" placeholder="Текущий пароль" className="w-full border rounded-lg px-3 py-2 text-sm" value={pwd.old_password} onChange={(e) => setPwd({ ...pwd, old_password: e.target.value })} />
        <input required type="password" minLength={6} placeholder="Новый пароль (от 6 символов)" className="w-full border rounded-lg px-3 py-2 text-sm" value={pwd.new_password} onChange={(e) => setPwd({ ...pwd, new_password: e.target.value })} />
        <button className="bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium">Обновить пароль</button>
      </form>
    </div>
  );
}
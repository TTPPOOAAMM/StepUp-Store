import React, { useEffect, useState } from 'react';
import { Database, Download, Upload, Search } from 'lucide-react';
import { apiDownload, apiFetch } from '../api';

export default function AdminPage({ notify }) {
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [userFilter, setUserFilter] = useState({ search: '', role_name: '' });
  const [logs, setLogs] = useState([]);
  const [logFilter, setLogFilter] = useState({ action_type: '', limit: '100' });
  const [settingsList, setSettingsList] = useState([]);
  const [backups, setBackups] = useState([]);

  const loadUsers = () => {
    const p = new URLSearchParams();
    if (userFilter.search) p.append('search', userFilter.search);
    if (userFilter.role_name) p.append('role_name', userFilter.role_name);
    return apiFetch(`/api/admin/users?${p.toString()}`).then(setUsers);
  };

  const loadLogs = () => {
    const p = new URLSearchParams({ limit: logFilter.limit });
    if (logFilter.action_type) p.append('action_type', logFilter.action_type);
    return apiFetch(`/api/admin/logs?${p.toString()}`).then(setLogs);
  };

  const loadAll = async () => {
    try {
      const [, , s, b] = await Promise.all([
        loadUsers(),
        loadLogs(),
        apiFetch('/api/admin/settings'),
        apiFetch('/api/admin/backups'),
      ]);
      setSettingsList(s);
      setBackups(b);
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  useEffect(() => { loadAll(); }, []);
  useEffect(() => { loadUsers().catch((e) => notify(e.message, 'error')); }, [userFilter]);
  useEffect(() => { loadLogs().catch((e) => notify(e.message, 'error')); }, [logFilter]);

  const changeRole = async (id, role_name) => {
    try {
      await apiFetch(`/api/admin/users/${id}/role`, { method: 'PATCH', body: JSON.stringify({ role_name }) });
      notify('Роль обновлена');
      loadAll();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const toggleBlock = async (id, is_blocked) => {
    try {
      await apiFetch(`/api/admin/users/${id}/block`, { method: 'PATCH', body: JSON.stringify({ is_blocked }) });
      notify(is_blocked ? 'Пользователь заблокирован' : 'Пользователь разблокирован');
      loadAll();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const runBackup = async () => {
    try {
      const res = await apiFetch('/api/admin/backups/run', { method: 'POST' });
      notify(`Резервная копия создана: ${res.file_name}`);
      loadAll();
    } catch (e) {
      notify(e.message, 'error');
    }
  };

  const importSql = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch('/api/io/import/sql', { method: 'POST', body: fd });
      notify(res.message);
      loadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {[
          ['users', 'Пользователи и роли'],
          ['logs', 'Системные логи'],
          ['backups', 'Бэкапы и SQL'],
          ['settings', 'Настройки'],
        ].map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-2 rounded-xl text-sm font-medium ${
              tab === k ? 'bg-slate-900 text-white' : 'bg-white border text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'users' && (
        <div className="space-y-3">
          <div className="bg-white p-3 rounded-xl border flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                placeholder="Поиск по ФИО или email..."
                className="w-full pl-9 pr-3 py-1.5 border rounded-lg text-sm"
                value={userFilter.search}
                onChange={(e) => setUserFilter({ ...userFilter, search: e.target.value })}
              />
            </div>
            <select className="border rounded-lg px-3 py-1.5 text-sm" value={userFilter.role_name} onChange={(e) => setUserFilter({ ...userFilter, role_name: e.target.value })}>
              <option value="">Все роли</option>
              <option value="customer">Покупатели</option>
              <option value="manager">Менеджеры</option>
              <option value="admin">Администраторы</option>
            </select>
          </div>

          <div className="bg-white rounded-xl border overflow-x-auto">
            <table className="w-full min-w-[580px] text-sm text-left">
              <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-3">ID</th>
                  <th className="p-3">ФИО / Email</th>
                  <th className="p-3">Роль</th>
                  <th className="p-3">Статус</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {users.map((u) => (
                  <tr key={u.user_id} className="hover:bg-slate-50/70">
                    <td className="p-3">{u.user_id}</td>
                    <td className="p-3">
                      <div className="font-medium">{u.last_name} {u.first_name}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="p-3">
                      <select className="border rounded-lg px-2 py-1 text-xs" value={u.role_name} onChange={(e) => changeRole(u.user_id, e.target.value)}>
                        <option value="customer">customer</option>
                        <option value="manager">manager</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td className="p-3">
                      <button
                        onClick={() => toggleBlock(u.user_id, !u.is_blocked)}
                        className={`px-3 py-1 rounded-lg text-xs font-medium ${
                          u.is_blocked ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {u.is_blocked ? 'Заблокирован (разбл.)' : 'Активен (забл.)'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="space-y-3">
          <div className="bg-white p-3 rounded-xl border flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                placeholder="Фильтр по событию (LOGIN, ORDER, DB_UPDATE, BACKUP...)"
                className="w-full pl-9 pr-3 py-1.5 border rounded-lg text-sm"
                value={logFilter.action_type}
                onChange={(e) => setLogFilter({ ...logFilter, action_type: e.target.value })}
              />
            </div>
            <select className="border rounded-lg px-3 py-1.5 text-sm" value={logFilter.limit} onChange={(e) => setLogFilter({ ...logFilter, limit: e.target.value })}>
              <option value="50">Последние 50</option>
              <option value="100">Последние 100</option>
              <option value="300">Последние 300</option>
            </select>
          </div>

          <div className="bg-white rounded-xl border overflow-x-auto">
            <table className="w-full min-w-[680px] text-xs text-left">
              <thead className="bg-slate-50 border-b uppercase text-slate-500">
                <tr>
                  <th className="p-2.5">Время</th>
                  <th className="p-2.5">Пользователь</th>
                  <th className="p-2.5">Событие</th>
                  <th className="p-2.5">Сущность</th>
                  <th className="p-2.5">Детали</th>
                  <th className="p-2.5">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {logs.map((l) => (
                  <tr key={l.log_id} className="hover:bg-slate-50/70">
                    <td className="p-2.5 text-slate-500 whitespace-nowrap">{new Date(l.created_at).toLocaleString('ru-RU')}</td>
                    <td className="p-2.5">{l.user_email || 'Система'}</td>
                    <td className="p-2.5 font-mono font-semibold text-indigo-700">{l.action_type}</td>
                    <td className="p-2.5">{l.entity_name} {l.entity_id ? `#${l.entity_id}` : ''}</td>
                    <td className="p-2.5 font-mono text-[11px] text-slate-500 max-w-xs truncate" title={l.details ? JSON.stringify(l.details) : ''}>
                      {l.details ? JSON.stringify(l.details) : '—'}
                    </td>
                    <td className="p-2.5 text-slate-400">{l.ip_address || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'backups' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border flex flex-wrap gap-3">
            <button onClick={runBackup} className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm flex items-center gap-2">
              <Database className="w-4 h-4" /> Создать резервную копию (monitor)
            </button>
            <button
              onClick={() => apiDownload('/api/io/export/sql', 'shoe_store_dump.sql').catch((e) => notify(e.message, 'error'))}
              className="bg-white border px-4 py-2 rounded-lg text-sm flex items-center gap-2"
            >
              <Download className="w-4 h-4" /> Экспорт SQL-дампа
            </button>
            <label className="bg-white border px-4 py-2 rounded-lg text-sm flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" /> Импорт SQL-файла
              <input type="file" accept=".sql" className="hidden" onChange={importSql} />
            </label>
          </div>

          <div className="bg-white rounded-xl border divide-y text-sm">
            {backups.map((b) => (
              <div key={b.backup_id} className="p-3 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
                <div className="min-w-0">
                  <div className="font-mono font-medium break-all">{b.file_name}</div>
                  <div className="text-xs text-slate-500">
                    {new Date(b.created_at).toLocaleString('ru-RU')} · {(b.file_size_bytes / 1024).toFixed(1)} КБ · {b.status}
                  </div>
                </div>
                {b.status === 'success' && (
                  <button onClick={() => apiDownload(`/api/admin/backups/${b.file_name}/download`, b.file_name)} className="text-indigo-600 text-xs hover:underline self-start sm:self-auto shrink-0">
                    Скачать
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="bg-white p-4 rounded-xl border space-y-3">
          {settingsList.map((s) => (
            <div key={s.setting_key} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
              <div className="min-w-0">
                <div className="font-mono text-sm font-semibold">{s.setting_key}</div>
                <div className="text-xs text-slate-500">{s.description}</div>
              </div>
              <input
                defaultValue={s.setting_value}
                onBlur={(e) =>
                  apiFetch(`/api/admin/settings/${s.setting_key}`, {
                    method: 'PUT',
                    body: JSON.stringify({ setting_value: e.target.value }),
                  })
                    .then(() => notify('Настройка сохранена'))
                    .catch((err) => notify(err.message, 'error'))
                }
                className="border rounded-lg px-3 py-1.5 text-sm w-full sm:w-64"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
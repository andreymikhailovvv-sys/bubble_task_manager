import AdminDatabaseMonitoring from './AdminDatabaseMonitoring';
import AdminPersonalStoragePolicy from './AdminPersonalStoragePolicy';
import AdminStorageCleanup from './AdminStorageCleanup';
import AdminStorageBackup from './AdminStorageBackup';
import { useEffect, useState } from 'react';
import { api, type AdminStorageStatus, type AdminStorageProbe } from '../lib/api';

const fmt = (bytes: number) => {
  const scale = bytes >= 1e9 ? 1e9 : bytes >= 1e6 ? 1e6 : bytes >= 1e3 ? 1e3 : 1;
  return (bytes / scale).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ' + ({ 1: 'Б', 1000: 'КБ', 1000000: 'МБ', 1000000000: 'ГБ' }[scale] ?? 'Б');
};
const names: Record<string, string> = { attachments: 'Задачи, подзадачи и события', 'ai-uploads': 'Вложения ИИ-чатов', 'ai-generated': 'Сгенерированные файлы ИИ' };
const connectionLabels: Record<AdminStorageStatus['connection'], string> = {
  configured: 'Настроено (требуется проверка)', not_configured: 'Не настроено',
  target_mismatch: 'Бакет, регион или endpoint не совпадает с B2B', shared_credentials: 'Нужен отдельный ключ доступа'
};
const stageLabels: Record<AdminStorageProbe['stage'], string> = {
  configuration: 'Проверьте конфигурацию', busy: 'Проверка уже выполняется', write: 'Ошибка записи',
  read: 'Ошибка чтения или контрольной суммы', delete: 'Ошибка удаления', complete: 'Запись, чтение и удаление успешны'
};
const modeLabels: Record<AdminStorageStatus['writeMode'], string> = { database: 'PostgreSQL', canary: 'S3 для тестовых аккаунтов', s3: 'S3 для всех', paused: 'Загрузка приостановлена' };
const button = 'rounded-lg border border-slate-600 px-3 py-2 text-sm disabled:opacity-50';

export default function AdminPersonalStorage({ password }: { password: string }) {
  const [status, setStatus] = useState<AdminStorageStatus | null>(null);
  const [probe, setProbe] = useState<AdminStorageProbe | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [backupConfirmed, setBackupConfirmed] = useState(false);
  const migration = status?.migration;
  const running = migration?.status === 'RUNNING';
  const inFlight = migration?.inFlight === true;
  useEffect(() => {
    if ((!running && !inFlight) || busy || !password) return;
    let cancelled = false;
    let loading = false;
    const timer = window.setInterval(async () => {
      if (loading) return;
      loading = true;
      try {
        const next = await api.adminStorageStatus(password);
        if (!cancelled) setStatus(next);
      } catch {
        if (!cancelled) setError('Не удалось обновить прогресс. Проверьте подключение и обновите статистику.');
      } finally { loading = false; }
    }, 15000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [running, inFlight, busy, password]);
  async function control(action: 'start' | 'pause') {
    setBusy(true); setError('');
    try {
      const result = await api.adminStorageMigrationControl(password, action, backupConfirmed);
      setStatus(previous => previous ? { ...previous, migration: result } : previous);
      setStatus(await api.adminStorageStatus(password));
    } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось изменить состояние миграции'); }
    finally { setBusy(false); }
  }
  async function refresh() {
    setBusy(true); setError(''); setStatus(null); setProbe(null);
    try { setStatus(await api.adminStorageStatus(password)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось получить статистику'); }
    finally { setBusy(false); }
  }
  async function check() {
    setBusy(true); setError(''); setProbe(null);
    try { setProbe(await api.adminStorageProbe(password)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Не удалось проверить S3'); }
    finally { setBusy(false); }
  }
  const database = status?.personal.reduce((sum, item) => sum + item.databaseBytes, 0) ?? 0;
  const personalS3 = status?.personal.reduce((sum, item) => sum + item.s3Bytes, 0) ?? 0;
  const remaining = status?.personal.reduce((sum, item) => sum + (item.remainingCount ?? 0), 0) ?? 0;
  const copied = status?.personal.reduce((sum, item) => sum + (item.copiedCount ?? 0), 0) ?? 0;
  const copiedBytes = status?.personal.reduce((sum, item) => sum + (item.copiedBytes ?? 0), 0) ?? 0;
  const progress = remaining + copied ? Math.round(100 * copied / (remaining + copied)) : 100;
  const capacity = status?.capacityBytes;
  const usagePercent = capacity && status ? 100 * status.accountedS3Bytes / capacity : null;
  return <section className="space-y-4 rounded-xl border border-slate-700 bg-slate-900/70 p-4" aria-label="Файловое хранилище">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-semibold">Файловое хранилище</h2><p className="text-sm text-slate-400">Общий приватный бакет B2B и B2C. Этап 5.2: независимый аудит и управляемая очистка оригиналов.</p></div>
      <button type="button" className={button} disabled={!password || busy} onClick={() => void refresh()}>Обновить статистику</button>
    </div>
    <AdminDatabaseMonitoring key={password} password={password}/>
    {!status && !busy && <p className="text-sm text-slate-400">Введите пароль администратора и загрузите статистику.</p>}
    {busy && <p role="status" className="text-sm text-slate-400">Выполняется запрос…</p>}
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {status && <>
      <div className="rounded-xl border border-slate-700 p-3 text-sm">Новые вложения задач: <strong>{modeLabels[status.writeMode]}</strong>{status.writeMode === 'canary' ? ' · тестовых аккаунтов: ' + status.canaryCount : ''}.</div>
      <div className="rounded-xl border border-slate-700 p-3 text-sm">Новые файлы ИИ: <strong>{modeLabels[status.aiWriteMode ?? 'database']}</strong>{status.aiWriteMode === 'canary' ? ' · тестовых аккаунтов: ' + status.aiCanaryCount : ''}.{status.aiUnsupportedWriteMode && <p role="alert" className="mt-1 text-amber-300">Неподдерживаемый режим ИИ. Используется PostgreSQL.</p>}</div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[['Личные файлы в PostgreSQL', fmt(database)], ['Личные файлы в S3', fmt(personalS3)], ['B2B в S3 (с резервами)', fmt(status.business.reservedBytes)]].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-700 bg-slate-950/60 p-3"><div className="text-xs text-slate-400">{label}</div><div className="mt-1 text-xl font-semibold tabular-nums">{value}</div></div>)}
      </div>
      <div className="rounded-xl border border-slate-700 p-3">
        <div className="flex flex-wrap justify-between gap-2 text-sm"><strong>Учтено в общем S3</strong><span>{fmt(status.accountedS3Bytes)} из {capacity ? fmt(capacity) : 'не задано'}</span></div>
        {usagePercent !== null && <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-label="Учтённое заполнение S3" aria-valuenow={Math.min(100, Math.round(usagePercent))} aria-valuemin={0} aria-valuemax={100}><div className={usagePercent >= 85 ? 'h-full bg-amber-400' : 'h-full bg-cyan-500'} style={{ width: Math.min(100, usagePercent) + '%' }}/></div>}
        <p className="mt-2 text-xs text-slate-400">Резерв загрузок: {status.pendingCount} · {fmt(status.pendingBytes)}; очередь удаления: {status.cleanupCount} · {fmt(status.cleanupBytes)}.</p>
        <p className="mt-2 text-sm">После полного переноса: <strong>{fmt(status.projectedS3Bytes)}</strong></p>
        {capacity && status.projectedS3Bytes > capacity ? <p role="alert" className="mt-1 text-sm text-amber-300">Прогноз превышает заданную ёмкость. Не запускайте миграцию.</p> : null}
        <p className="mt-2 text-xs text-slate-400">Оценка по метаданным приложения, включая резервы загрузок и ожидающие удаления объекты. Не учитывает сторонние объекты, версии, резервные копии и физический размер PostgreSQL. Фактический объём и тариф проверяйте в Timeweb.</p>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-slate-400"><tr><th className="p-2">Личные файлы</th><th className="p-2">Количество</th><th className="p-2">В базе</th><th className="p-2">В S3</th></tr></thead><tbody>
        {status.personal.map(item => <tr key={item.kind} className="border-t border-slate-700"><td className="p-2">{names[item.kind] ?? item.kind}</td><td className="p-2 tabular-nums">{item.count.toLocaleString('ru-RU')}</td><td className="p-2">{fmt(item.databaseBytes)}</td><td className="p-2">{fmt(item.s3Bytes)}</td></tr>)}
      </tbody></table></div>
      <AdminPersonalStoragePolicy key={password} password={password} onChanged={()=>{void api.adminStorageStatus(password).then(setStatus).catch(()=>setError('Не удалось обновить общую статистику.'));}}/>
      <AdminStorageBackup key={password} password={password}/>
      <AdminStorageCleanup key={password} password={password}/>
      {migration && <div className="space-y-3 rounded-xl border border-slate-700 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><strong>Перенос существующих файлов</strong><span className="text-sm">{({IDLE:'Не запущен',RUNNING:'Выполняется',PAUSED:'Приостановлен',FAILED:'Остановлен из-за ошибки',COMPLETE:'Копирование завершено'} as Record<string,string>)[migration.status] ?? migration.status}</span></div>
        <div className="flex justify-between gap-2 text-sm"><span>Проверенные копии: {copied} · {fmt(copiedBytes)}</span><span>Осталось: {remaining}</span></div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-label="Прогресс копирования" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-emerald-500" style={{width:progress+'%'}}/></div>
        <p className="text-xs text-slate-400">Переносится один файл за раз, с проверкой SHA-256. Оригиналы в PostgreSQL остаются. Счётчик копий не включает новые файлы, загруженные сразу в S3. Пауза завершает текущий файл, если он уже обрабатывается.</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs text-slate-400"><tr><th className="p-2">Категория</th><th className="p-2">Скопировано</th><th className="p-2">Осталось</th></tr></thead><tbody>{status.personal.map(item=><tr key={item.kind} className="border-t border-slate-700"><td className="p-2">{names[item.kind] ?? item.kind}</td><td className="p-2">{item.copiedCount}</td><td className="p-2">{item.remainingCount}</td></tr>)}</tbody></table></div>
        {inFlight && <p className="text-sm text-slate-400">Обрабатывается файл или ожидается освобождение аренды после перезапуска.</p>}
        {migration.lastError && <p role="alert" className="text-sm text-amber-300">{migration.lastError}{migration.lastKind ? ' · '+(names[migration.lastKind] ?? migration.lastKind) : ''}{migration.lastFileId ? ' · ID '+migration.lastFileId : ''}</p>}
        {migration.prerequisiteError && <p role="alert" className="text-sm text-amber-300">{migration.prerequisiteError}</p>}
        {!running && remaining > 0 && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={backupConfirmed} onChange={event=>setBackupConfirmed(event.target.checked)}/>Подтверждаю актуальную резервную копию PostgreSQL, независимое резервное копирование S3 и проверку доступного места в Timeweb.</label>}
        <div className="flex flex-wrap gap-2">{running ? <button type="button" className={button} disabled={busy} onClick={()=>void control('pause')}>Приостановить</button> : <button type="button" className={button} disabled={busy || inFlight || !backupConfirmed || Boolean(migration.prerequisiteError) || remaining===0 || !capacity || status.projectedS3Bytes>capacity} onClick={()=>void control('start')}>{migration.status==='IDLE' ? 'Начать копирование' : 'Продолжить копирование'}</button>}</div>
        {remaining===0 && <p className="text-sm text-emerald-300">Все существующие записи имеют объекты S3. Оригиналы, если ещё присутствуют, можно очистить только через отдельный аудит и подтверждение.</p>}
      </div>}
      <div className="space-y-2 rounded-xl border border-slate-700 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><strong>Подключение личного S3</strong><button type="button" className={button} disabled={busy || status.connection !== 'configured'} onClick={() => void check()}>Проверить S3</button></div>
        <p className="text-sm">{probe?.ok ? 'Подключено' : probe ? 'Проверка не пройдена' : connectionLabels[status.connection]}</p>
        <p className="text-xs text-slate-400">Проверка создаёт и удаляет только временный объект в personal/v1/health/. Корпоративные файлы не затрагиваются.</p>
        {probe && <p role="status" className={probe.ok ? 'text-sm text-emerald-300' : 'text-sm text-amber-300'}>{stageLabels[probe.stage]} · {new Date(probe.checkedAt).toLocaleString('ru-RU')}{probe.cleanupFailed ? '. Временный объект мог остаться в health/.' : ''}</p>}
        {status.unsupportedWriteMode && <p role="alert" className="text-sm text-amber-300">Неподдерживаемый режим записи проигнорирован. Используется безопасный режим PostgreSQL.</p>}
        <p className="text-xs text-slate-400">Статистика: {new Date(status.checkedAt).toLocaleString('ru-RU')}. Очистка старых файлов доступна только через отдельное подтверждение.</p>
      </div>
    </>}
  </section>;
}

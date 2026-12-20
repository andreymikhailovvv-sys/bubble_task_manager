import AdminMarketingAnalytics from './components/AdminMarketingAnalytics';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api, type AdminBroadcastImage, type AdminBroadcastTarget, type AdminSubscriptionPlan, type AdminSubscriptionChange, type AdminUser, type CreditUsageStatistics, type SubscriptionLinks, type AdminWorkOrganization, type AdminWorkCreditHistory, type WorkModulePolicy } from './lib/api';
import { CreditUsageStats } from './components/CreditUsageStats';

const PLAN_LABELS: Record<AdminSubscriptionPlan, string> = { free: 'Без подписки', start: 'Старт', pro: 'Про', max: 'Максимум' };
const PLAN_CREDITS: Record<AdminSubscriptionPlan, number> = { free: 0, start: 2500, pro: 6000, max: 13000 };
const formatAdminDate = (value: string | null) => value ? new Date(value).toLocaleString('ru-RU') : '—';
const activePlan = (user: AdminUser) => user.subscriptionPlan !== 'free' && Boolean(user.subscriptionExpiresAt && new Date(user.subscriptionExpiresAt).getTime() > Date.now());
const BROADCAST_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BROADCAST_MAX_IMAGE_BYTES = 8 * 1024 * 1024;

const readBroadcastImage = (file: File): Promise<{ payload: AdminBroadcastImage; previewUrl: string }> => new Promise((resolve, reject) => {
  if (!BROADCAST_IMAGE_TYPES.has(file.type)) {
    reject(new Error('Для рассылки поддерживаются JPG, PNG и WEBP'));
    return;
  }
  if (file.size > BROADCAST_MAX_IMAGE_BYTES) {
    reject(new Error('Изображение должно быть не больше 8 МБ'));
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('Не удалось прочитать изображение'));
  reader.onload = () => {
    const result = typeof reader.result === 'string' ? reader.result : '';
    const contentBase64 = result.split(',')[1] ?? '';
    if (!contentBase64) {
      reject(new Error('Не удалось прочитать изображение'));
      return;
    }
    resolve({
      payload: { fileName: file.name, mimeType: file.type, contentBase64 },
      previewUrl: result
    });
  };
  reader.readAsDataURL(file);
});

import WorkSchedulePresetAdmin from './WorkSchedulePresetAdmin';
import {WorkManagedMembersAdmin} from './WorkManagedCredentials';
import WorkStorageQuota from './WorkStorageQuota';
import AdminPersonalStorage from './components/AdminPersonalStorage';
import WorkModuleSettings from './WorkModuleSettings';
import WorkCreateDialog from './WorkCreateDialog';

export default function AdminPage() {
  const [password, setPassword] = useState('');
  const [workOrganizations,setWorkOrganizations]=useState<AdminWorkOrganization[]>([]);
  const [selectedWorkId,setSelectedWorkId]=useState('');
  const [workCredits,setWorkCredits]=useState('100');
  const [workCreditHistory,setWorkCreditHistory]=useState<AdminWorkCreditHistory[]>([]);
  const [workBusy,setWorkBusy]=useState(false);
  const [workError,setWorkError]=useState('');
  const [workCreateOpen,setWorkCreateOpen]=useState(false);
  const [workCreateName,setWorkCreateName]=useState('');
  const [workCreateOwner,setWorkCreateOwner]=useState('');
  const [workOwnerLink,setWorkOwnerLink]=useState(''),[workAccessBusy,setWorkAccessBusy]=useState(false);
  const [workCreatePolicy,setWorkCreatePolicy]=useState<WorkModulePolicy>({enabledModules:['projects'],hiddenTabs:['ai']});
  const [workCreateBusy,setWorkCreateBusy]=useState(false);
  const [workCreateError,setWorkCreateError]=useState('');
  const [workView,setWorkView]=useState<'users'|'organizations'|'storage'|'marketing'>('users');
  const [error, setError] = useState('');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [modelAccessSaving,setModelAccessSaving]=useState(false);
  const [modelAccessError,setModelAccessError]=useState('');
  const changeModelAccess=async(user:AdminUser)=>{setModelAccessSaving(true);setModelAccessError('');try{const result=await api.adminSetProfessionalModelSelection(password,user.id,!user.professionalAiModelSelection);setUsers(previous=>previous.map(item=>item.id===result.user.id?{...item,...result.user}:item));}catch(error){setModelAccessError(error instanceof Error?error.message:'Не удалось сохранить доступ');}finally{setModelAccessSaving(false);}};
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [creditsToAdd, setCreditsToAdd] = useState('10');
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [subscriptionLinks, setSubscriptionLinks] = useState<SubscriptionLinks>({ start: '', pro: '', max: '' });
  const [subscriptionLinksSaving, setSubscriptionLinksSaving] = useState(false);
  const [savingModel,setSavingModel]=useState(false);
  const [creditUsageStatistics, setCreditUsageStatistics] = useState<CreditUsageStatistics | null>(null);
  const [creditUsageLoading, setCreditUsageLoading] = useState(false);
  const [creditUsageError, setCreditUsageError] = useState<string | null>(null);
  const [creditUsageMonth, setCreditUsageMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [creditUsageExporting, setCreditUsageExporting] = useState(false);
  const [subscriptionUpdating, setSubscriptionUpdating] = useState(false);
  const [subscriptionDraft, setSubscriptionDraft] = useState<AdminSubscriptionPlan>('free');
  const [subscriptionReason, setSubscriptionReason] = useState('');
  const [subscriptionNotice, setSubscriptionNotice] = useState('');
  const [subscriptionHistory, setSubscriptionHistory] = useState<AdminSubscriptionChange[]>([]);
  const [subscriptionHistoryError, setSubscriptionHistoryError] = useState('');
  const [subscriptionHistoryLoading, setSubscriptionHistoryLoading] = useState(false);
  const [subscriptionHistoryRevision, setSubscriptionHistoryRevision] = useState(0);
  const [broadcastTarget, setBroadcastTarget] = useState<AdminBroadcastTarget>('all');
  const [broadcastUserId, setBroadcastUserId] = useState('');
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastImage, setBroadcastImage] = useState<AdminBroadcastImage | null>(null);
  const [broadcastImagePreview, setBroadcastImagePreview] = useState<string | null>(null);
  const [broadcastSending, setBroadcastSending] = useState(false);
  const [broadcastStatus, setBroadcastStatus] = useState<string | null>(null);

  async function loadUsers(event?: FormEvent) {
    event?.preventDefault();
    setError('');
    setLoading(true);
    try {
      const [response, linksResponse] = await Promise.all([api.adminGetUsers({ password }), api.getSubscriptionLinks()]);
      setUsers(response.users);
      const companyResponse=await api.adminListWorkOrganizations(password);
      setWorkOrganizations(companyResponse.organizations);
      setSelectedWorkId(previous=>previous || companyResponse.organizations[0]?.id || '');
      setSubscriptionLinks(linksResponse.links);
      if (response.users.length > 0 && !selectedUserId) {
        setSelectedUserId(response.users[0].id);
      }
      if (!broadcastUserId) {
        setBroadcastUserId(response.users.find((user) => user.telegramLinked)?.id ?? response.users[0]?.id ?? '');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить пользователей');
    } finally {
      setLoading(false);
    }
  }

  useEffect(()=>{
    if(!password||!selectedWorkId)return;
    let live=true;
    void api.adminWorkCreditHistory(password,selectedWorkId)
      .then(v=>{if(live)setWorkCreditHistory(v.history);})
      .catch(e=>{if(live)setWorkError(e instanceof Error?e.message:'Ошибка загрузки истории');});
    return()=>{live=false;};
  },[password,selectedWorkId]);
  async function addWorkCredits(event:FormEvent){
    event.preventDefault();
    const credits=Number(workCredits);
    if(!selectedWorkId||!Number.isSafeInteger(credits)||credits<1||credits>100000){
      setWorkError('Укажите от 1 до 100000 целых кредитов');return;
    }
    setWorkBusy(true);setWorkError('');
    try{
      const result=await api.adminGrantWorkCredits(password,selectedWorkId,credits);
      setWorkOrganizations(prev=>prev.map(org=>org.id===selectedWorkId?{...org,aiCreditsMilli:result.aiCreditsMilli}:org));
      const rows=await api.adminWorkCreditHistory(password,selectedWorkId);
      setWorkCreditHistory(rows.history);
    }catch(e){setWorkError(e instanceof Error?e.message:'Ошибка начисления кредитов');}
    finally{setWorkBusy(false);}
  }
  async function createWorkCompany(event:FormEvent){
    event.preventDefault();if(workCreateBusy)return;
    setWorkCreateBusy(true);setWorkCreateError('');
    try{
      const {organization,invitationUrl}=await api.adminCreateWorkOrganization(password,workCreateName,workCreateOwner,workCreatePolicy);
      setWorkOrganizations(prev=>[organization,...prev]);setSelectedWorkId(organization.id);setWorkOwnerLink(invitationUrl??'');setWorkCreateOpen(false);
    }catch(e){setWorkCreateError(e instanceof Error?e.message:'Не удалось создать организацию');}
    finally{setWorkCreateBusy(false);}
  }
  const selectedWork=workOrganizations.find(org=>org.id===selectedWorkId);
  const selectedUser = users.find((user) => user.id === selectedUserId) ?? null;
  const telegramUsers = useMemo(() => users.filter((user) => user.telegramLinked), [users]);
  const broadcastAudienceCount = useMemo(() => {
    if (broadcastTarget === 'user') return telegramUsers.some((user) => user.id === broadcastUserId) ? 1 : 0;
    if (broadcastTarget === 'paid') return telegramUsers.filter((user) => activePlan(user)).length;
    if (broadcastTarget === 'free') return telegramUsers.filter((user) => !activePlan(user)).length;
    return telegramUsers.length;
  }, [broadcastTarget, broadcastUserId, telegramUsers]);

  useEffect(() => {
    if (!selectedUserId || !password) {
      setCreditUsageStatistics(null);
      return;
    }
    let cancelled = false;
    setCreditUsageLoading(true);
    setCreditUsageError(null);
    void api.adminGetCreditUsageStatistics({ password, userId: selectedUserId })
      .then((result) => {
        if (!cancelled) setCreditUsageStatistics(result.statistics);
      })
      .catch((error) => {
        if (!cancelled) setCreditUsageError(error instanceof Error ? error.message : 'Не удалось загрузить статистику');
      })
      .finally(() => {
        if (!cancelled) setCreditUsageLoading(false);
      });
    return () => { cancelled = true; };
  }, [selectedUserId, password]);

  async function exportCreditUsage() {
    if (!selectedUser) return;
    setCreditUsageExporting(true);
    setCreditUsageError(null);
    try {
      const result = await api.adminDownloadCreditUsageExcel({
        password,
        userId: selectedUser.id,
        month: creditUsageMonth
      });
      const url = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = result.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setCreditUsageError(error instanceof Error ? error.message : 'Не удалось выгрузить статистику');
    } finally {
      setCreditUsageExporting(false);
    }
  }

  useEffect(() => {
    setSubscriptionDraft(selectedUser?.subscriptionPlan ?? 'free');
  }, [selectedUserId, selectedUser?.subscriptionPlan, selectedUser?.subscriptionExpiresAt]);
  useEffect(() => { setSubscriptionReason(''); setSubscriptionNotice(''); }, [selectedUserId]);

  useEffect(() => {
    setSubscriptionHistory([]);
    setSubscriptionHistoryError('');
    if (!selectedUserId || !password) return;
    let alive = true;
    setSubscriptionHistoryLoading(true);
    void api.adminGetSubscriptionHistory(password, selectedUserId)
      .then(result => { if (alive) setSubscriptionHistory(result.history); })
      .catch(error => { if (alive) setSubscriptionHistoryError(error instanceof Error ? error.message : 'Не удалось загрузить историю'); })
      .finally(() => { if (alive) setSubscriptionHistoryLoading(false); });
    return () => { alive = false; };
  }, [selectedUserId, password, subscriptionHistoryRevision]);

  async function resetDailyLimit(){
    if(!selectedUser||subscriptionUpdating||!activePlan(selectedUser))return;
    const target=selectedUser;
    if(!window.confirm('Сбросить дневной лимит этого пользователя? Недельный и месячный расход, открытые резервы, баланс и срок подписки не изменятся.'))return;
    setSubscriptionUpdating(true);setError('');setSubscriptionNotice('');
    try{const result=await api.adminResetDailySubscriptionLimit({password,userId:target.id,expectedPeriod:target.aiCreditsPeriod,requestId:crypto.randomUUID(),reason:subscriptionReason});setUsers(prev=>prev.map(user=>user.id===result.user.id?{...user,...result.user}:user));setSubscriptionHistoryRevision(v=>v+1);setSubscriptionNotice('Дневной лимит сброшен. Недельный и месячный лимиты сохранены.');}
    catch(error){setError(error instanceof Error?error.message:'Не удалось сбросить дневной лимит');}finally{setSubscriptionUpdating(false);}
  }
  async function updateAllowance(){
    if(!selectedUser||subscriptionUpdating||!activePlan(selectedUser))return;
    const target=selectedUser;
    const raw=window.prompt('Новый общий лимит на текущий период (в кредитах). Уже потраченная сумма сохранится.',String((target.subscriptionAllowanceMilli||PLAN_CREDITS[target.subscriptionPlan]*1000)/1000));
    if(raw===null)return;
    const credits=Number(raw);
    if(!Number.isInteger(credits)||credits<1||credits>1000000){setError('Введите целое число от 1 до 1 000 000');return;}
    setSubscriptionUpdating(true);setError('');setSubscriptionNotice('');
    try{const result=await api.adminSetSubscriptionAllowance({password,userId:target.id,credits,expectedPeriod:target.aiCreditsPeriod,expectedAllowanceMilli:target.subscriptionAllowanceMilli??0,requestId:crypto.randomUUID(),reason:subscriptionReason});
      setUsers(prev=>prev.map(user=>user.id===result.user.id?{...user,...result.user}:user));setSubscriptionHistoryRevision(v=>v+1);setSubscriptionNotice('Лимит текущего периода обновлён.');
    }catch(error){setError(error instanceof Error?error.message:'Не удалось изменить лимит');}finally{setSubscriptionUpdating(false);}
  }
  async function updateSubscriptionPlan(subscriptionPlan: AdminSubscriptionPlan) {
    if (!selectedUser || subscriptionUpdating) return;
    const target = selectedUser;
    const active = activePlan(target);
    const prompt = subscriptionPlan === 'free'
      ? 'Отменить подписку? Неиспользованный лимит сгорит, бонусные и купленные кредиты сохранятся. Возврат оплаты не производится.'
      : `Выдать тариф «${PLAN_LABELS[subscriptionPlan]}» бесплатно на один календарный месяц? Начислится ${PLAN_CREDITS[subscriptionPlan].toLocaleString('ru-RU')} кредитов в месячный лимит.` +
        (active ? ' Текущий период и его неиспользованный лимит будут заменены; возврата оплаты нет.' : '');
    if (!window.confirm(prompt)) return;
    setSubscriptionUpdating(true);
    setError('');
    setSubscriptionNotice('');
    try {
      const result = await api.adminSetSubscriptionPlan({
        password, userId: target.id, subscriptionPlan, requestId: crypto.randomUUID(),
        expectedPeriod: target.aiCreditsPeriod, expectedPlan: target.subscriptionPlan,
        expectedExpiresAt: target.subscriptionExpiresAt, reason: subscriptionReason
      });
      setUsers(prev => prev.map(user => user.id === result.user.id ? { ...user, ...result.user } : user));
      setSubscriptionReason('');
      setSubscriptionNotice(result.changed ? 'Подписка успешно изменена.' : 'Изменений нет: повторное начисление не произведено.');
      setSubscriptionHistoryRevision(value => value + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось изменить тариф');
    } finally {
      setSubscriptionUpdating(false);
    }
  }

  async function handleBroadcastImage(file?: File) {
    setBroadcastStatus(null);
    if (!file) {
      setBroadcastImage(null);
      setBroadcastImagePreview(null);
      return;
    }
    try {
      const result = await readBroadcastImage(file);
      setBroadcastImage(result.payload);
      setBroadcastImagePreview(result.previewUrl);
    } catch (e) {
      setBroadcastImage(null);
      setBroadcastImagePreview(null);
      setBroadcastStatus(e instanceof Error ? e.message : 'Не удалось прикрепить изображение');
    }
  }

  async function sendBroadcast(event: FormEvent) {
    event.preventDefault();
    if (!broadcastText.trim() && !broadcastImage) {
      setBroadcastStatus('Введите текст или прикрепите изображение.');
      return;
    }
    if (broadcastTarget === 'user' && !broadcastUserId) {
      setBroadcastStatus('Выберите пользователя.');
      return;
    }
    setBroadcastSending(true);
    setBroadcastStatus(null);
    try {
      const result = await api.adminSendBroadcast({
        password,
        target: broadcastTarget,
        ...(broadcastTarget === 'user' ? { userId: broadcastUserId } : {}),
        text: broadcastText,
        image: broadcastImage
      });
      setBroadcastStatus(`Рассылка завершена: отправлено ${result.sent} из ${result.requested}${result.failed ? `, ошибок: ${result.failed}` : ''}.`);
    } catch (e) {
      setBroadcastStatus(e instanceof Error ? e.message : 'Не удалось выполнить рассылку');
    } finally {
      setBroadcastSending(false);
    }
  }

  async function addCredits(event: FormEvent) {
    event.preventDefault();
    if (!selectedUser) return;
    const amount = Number(creditsToAdd);
    if (!Number.isInteger(amount) || amount <= 0) {
      setError('Введите целое положительное число кредитов');
      return;
    }
    setError('');
    setUpdating(true);
    try {
      const result = await api.adminAddCredits({
        password,
        userId: selectedUser.id,
        creditsToAdd: amount
      });
      setUsers((prev) => prev.map((user) => (user.id === result.user.id ? { ...user, ...result.user } : user)));
      setCreditsToAdd('10');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось обновить кредиты');
    } finally {
      setUpdating(false);
    }
  }


  async function saveSubscriptionLinks(event: FormEvent) {
    event.preventDefault();
    setError('');
    setSubscriptionLinksSaving(true);
    try {
      const result = await api.adminSaveSubscriptionLinks({ password, links: subscriptionLinks });
      setSubscriptionLinks(result.links);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить ссылки подписок');
    } finally {
      setSubscriptionLinksSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
      <div className="mx-auto max-w-5xl space-y-4">
        <h1 className="text-2xl font-semibold">Админ-панель</h1>
        <p className="text-sm text-slate-300">Страница для ручного управления AI-кредитами пользователей.</p>

        <form onSubmit={loadUsers} className="flex flex-col gap-3 rounded-xl border border-slate-700 bg-slate-900/70 p-4 sm:flex-row sm:items-end">
          <label className="flex-1 text-sm">
            Пароль администратора
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 outline-none ring-cyan-400 focus:ring-2"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="rounded-md bg-cyan-600 px-4 py-2 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Загрузка...' : 'Показать пользователей'}
          </button>
        </form>

        {error ? <div className="rounded-md border border-rose-500/60 bg-rose-500/10 p-3 text-sm text-rose-100">{error}</div> : null}


        <form onSubmit={saveSubscriptionLinks} className="rounded-xl border border-fuchsia-400/25 bg-gradient-to-br from-slate-900/90 to-fuchsia-950/30 p-4 shadow-xl">
          <div className="mb-3">
            <h2 className="text-lg font-semibold text-fuchsia-100">Ссылки на оплату подписок</h2>
            <p className="text-xs text-slate-400">Настройте отдельную ссылку для кнопки «Купить подписку» в каждом тарифе.</p>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {([
              ['start', 'Старт'],
              ['pro', 'Про'],
              ['max', 'Максимум']
            ] as const).map(([key, label]) => (
              <label key={key} className="text-sm text-slate-200">
                {label}
                <input
                  type="url"
                  placeholder="https://..."
                  value={subscriptionLinks[key]}
                  onChange={(event) => setSubscriptionLinks((prev) => ({ ...prev, [key]: event.target.value }))}
                  className="mt-1 w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm outline-none ring-fuchsia-400 focus:ring-2"
                />
              </label>
            ))}
          </div>
          <button
            type="submit"
            disabled={subscriptionLinksSaving}
            className="mt-4 rounded-md bg-fuchsia-600 px-4 py-2 text-sm font-medium text-white hover:bg-fuchsia-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {subscriptionLinksSaving ? 'Сохранение...' : 'Сохранить ссылки'}
          </button>
        </form>

        <form onSubmit={sendBroadcast} className="rounded-xl border border-cyan-400/25 bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-cyan-950/25 p-4 shadow-xl">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-cyan-100">Рассылка в Telegram-боте «Планировыч»</h2>
              <p className="mt-1 text-xs text-slate-400">Получат только пользователи, у которых подключён бот. Для платных/бесплатных сегментов используется тариф в карточке пользователя.</p>
            </div>
            <div className="rounded-full border border-cyan-400/20 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-200">
              Получателей: {broadcastAudienceCount}
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="text-sm text-slate-200">
              Аудитория
              <select value={broadcastTarget} onChange={(event) => setBroadcastTarget(event.target.value as AdminBroadcastTarget)} className="mt-1 w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm outline-none ring-cyan-400 focus:ring-2">
                <option value="all">Все пользователи бота</option>
                <option value="paid">Владельцы платных подписок</option>
                <option value="free">Пользователи без подписки</option>
                <option value="user">Конкретный пользователь</option>
              </select>
            </label>
            {broadcastTarget === 'user' ? (
              <label className="text-sm text-slate-200">
                Пользователь
                <select value={broadcastUserId} onChange={(event) => setBroadcastUserId(event.target.value)} className="mt-1 w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm outline-none ring-cyan-400 focus:ring-2">
                  <option value="">Выберите пользователя</option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id} disabled={!user.telegramLinked}>
                      {user.name || user.username || user.email || user.id}{user.telegramLinked ? '' : ' · бот не подключён'}
                    </option>
                  ))}
                </select>
              </label>
            ) : <div className="rounded-lg border border-slate-700 bg-slate-950/45 p-3 text-xs leading-relaxed text-slate-400">Массовая рассылка выполняется последовательно, чтобы не упираться в лимиты Telegram.</div>}
          </div>

          <label className="mt-3 block text-sm text-slate-200">
            Сообщение
            <textarea value={broadcastText} onChange={(event) => setBroadcastText(event.target.value)} rows={6} placeholder="Текст сообщения. Можно использовать **жирное выделение**." className="mt-1 w-full resize-y rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm leading-relaxed outline-none ring-cyan-400 focus:ring-2" />
          </label>

          <div className="mt-3 flex flex-wrap items-start gap-3">
            <label className="cursor-pointer rounded-md border border-slate-600 bg-slate-800 px-3 py-2 text-sm font-medium text-slate-100 hover:border-cyan-400">
              Прикрепить изображение
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => void handleBroadcastImage(event.target.files?.[0])} />
            </label>
            {broadcastImage ? (
              <div className="flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-950/55 p-2">
                {broadcastImagePreview ? <img src={broadcastImagePreview} alt="" className="h-14 w-14 rounded-md object-cover" /> : null}
                <div className="max-w-[240px]">
                  <div className="truncate text-xs font-medium text-slate-200">{broadcastImage.fileName}</div>
                  <button type="button" className="mt-1 text-xs text-rose-300 underline" onClick={() => void handleBroadcastImage()}>Убрать</button>
                </div>
              </div>
            ) : <span className="self-center text-xs text-slate-500">JPG, PNG или WEBP, до 8 МБ</span>}
          </div>

          {broadcastStatus ? <div className="mt-3 rounded-lg border border-slate-700 bg-slate-950/55 p-3 text-sm text-slate-200">{broadcastStatus}</div> : null}

          <button type="submit" disabled={broadcastSending || broadcastAudienceCount === 0} className="mt-4 rounded-md bg-gradient-to-r from-cyan-600 to-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-lg hover:from-cyan-500 hover:to-indigo-500 disabled:cursor-not-allowed disabled:opacity-50">
            {broadcastSending ? 'Отправка…' : `Отправить рассылку · ${broadcastAudienceCount}`}
          </button>
        </form>

        <div className="flex flex-wrap gap-2 rounded-xl border border-slate-700 bg-slate-900/70 p-2">
          <button type="button" onClick={()=>setWorkView('users')} className={`rounded-lg px-4 py-2 text-sm ${workView==='users'?'bg-cyan-700 text-white':'text-slate-300'}`}>Пользователи</button>
          <button type="button" onClick={()=>setWorkView('organizations')} className={`rounded-lg px-4 py-2 text-sm ${workView==='organizations'?'bg-cyan-700 text-white':'text-slate-300'}`}>Организации ({workOrganizations.length})</button>
          <button type="button" onClick={()=>setWorkView('storage')} className={`rounded-lg px-4 py-2 text-sm ${workView==='storage'?'bg-cyan-700 text-white':'text-slate-300'}`}>Хранилище</button>
          <button type="button" onClick={()=>setWorkView('marketing')} className={`rounded-lg px-4 py-2 text-sm ${workView==='marketing'?'bg-cyan-700 text-white':'text-slate-300'}`}>Маркетинг</button>
        </div>
        {workView==='marketing'&&<AdminMarketingAnalytics key={password} password={password}/>}
        {workView==='storage'&&<AdminPersonalStorage key={password} password={password}/>}
        {workView==='organizations'&&<div className="grid gap-4 md:grid-cols-[320px_1fr]">
          <section className="rounded-xl border border-slate-700 bg-slate-900/70 p-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Корпоративные аккаунты</h2>
            <button type="button" className="rounded-lg bg-cyan-700 px-3 py-2 text-sm text-white" onClick={()=>{setWorkCreateName('');setWorkCreateOwner('');setWorkCreatePolicy({enabledModules:['projects'],hiddenTabs:['ai']});setWorkCreateError('');setWorkCreateOpen(true);}}>Создать организацию</button></div>
            {workCreateOpen&&<WorkCreateDialog admin title="Создать организацию" busy={workCreateBusy} error={workCreateError} onClose={()=>setWorkCreateOpen(false)}>
              <form className="grid gap-4" onSubmit={createWorkCompany}>
                <label className="grid gap-2">Название<input className="rounded-lg border border-slate-600 bg-slate-950 px-3 py-2" required minLength={2} maxLength={100} value={workCreateName} onChange={e=>setWorkCreateName(e.target.value)}/></label>
                <label className="grid gap-2">Владелец<select className="rounded-lg border border-slate-600 bg-slate-950 px-3 py-2" value={workCreateOwner} onChange={e=>setWorkCreateOwner(e.target.value)}><option value="">Пригласить владельца по ссылке</option>{users.filter(user=>!user.isGuest).map(user=><option key={user.id} value={user.id}>{user.name||user.username||user.email||user.id} · {user.username||user.email||user.id}</option>)}</select></label>
                <div className="grid gap-2 text-sm">{(['projects','schedule','storage','social','ai'] as const).map(key=><label key={key} className="flex items-center gap-2"><input type="checkbox" checked={workCreatePolicy.enabledModules.includes(key)} onChange={e=>{const checked=e.target.checked;setWorkCreatePolicy(p=>({...p,enabledModules:checked?[...p.enabledModules,key]:p.enabledModules.filter(k=>k!==key),hiddenTabs:key==='ai'?(checked?p.hiddenTabs.filter(k=>k!=='ai'):[...new Set([...p.hiddenTabs,'ai' as const])]):p.hiddenTabs}));}}/>{key==='projects'?'Поручения':key==='schedule'?'Экскурсионное расписание':key==='storage'?'Файлы':key==='social'?'Социальные сети':'Общий чат с ИИ'}</label>)}
                  <label className="flex items-center gap-2"><input type="checkbox" checked={!workCreatePolicy.hiddenTabs.includes('team')} onChange={e=>{const checked=e.target.checked;setWorkCreatePolicy(p=>({...p,hiddenTabs:checked?p.hiddenTabs.filter(k=>k!=='team'):[...p.hiddenTabs,'team']}));}}/> Команда в меню</label>
                </div>
                <button type="submit" className="rounded-lg bg-cyan-700 px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={workCreateBusy||workCreateName.trim().length<2}>{workCreateBusy?'Создаём…':'Создать'}</button>
              </form>
            </WorkCreateDialog>}
            <div className="max-h-[60vh] space-y-2 overflow-auto">
              {workOrganizations.map(org=><button key={org.id} type="button" onClick={()=>{setSelectedWorkId(org.id);setWorkOwnerLink('');}}
                className={`w-full rounded-lg border p-3 text-left text-sm ${org.id===selectedWorkId?'border-cyan-500 bg-cyan-950/40':'border-slate-700 bg-slate-800/40'}`}>
                <strong className="block">{org.name}</strong>
                <span className="block mt-1 text-xs text-slate-400">{(org.aiCreditsMilli/1000).toLocaleString('ru-RU',{maximumFractionDigits:3})} кредитов · {org.membersCount} участников · {org.projectsCount} проектов</span>
              </button>)}
            </div>
          </section>
          <section className="rounded-xl border border-slate-700 bg-slate-900/70 p-4">
            {selectedWork?<><h2 className="text-lg font-semibold">{selectedWork.name}</h2>
              <p className="mt-2 text-sm text-slate-300">Корпоративный баланс: <strong>{(selectedWork.aiCreditsMilli/1000).toLocaleString('ru-RU',{maximumFractionDigits:3})}</strong> кредитов</p>
              <p className="mt-1 text-xs text-slate-500">ID: {selectedWork.id}</p>
              <div className="mt-3 flex flex-wrap gap-2"><button type="button" className="rounded-lg bg-cyan-700 px-3 py-2 text-sm text-white disabled:opacity-50" disabled={workAccessBusy} onClick={async()=>{setWorkAccessBusy(true);setWorkError('');const tab=window.open('about:blank','_blank');if(tab)tab.opener=null;try{const {url}=await api.adminWorkAccessLink(password,selectedWork.id,'service');if(tab)tab.location.replace(url);else window.location.assign(url);}catch(e){tab?.close();setWorkError(e instanceof Error?e.message:'Не удалось войти');}finally{setWorkAccessBusy(false);}}}>Войти как администратор сервиса</button><button type="button" className="rounded-lg border border-slate-600 px-3 py-2 text-sm disabled:opacity-50" disabled={workAccessBusy} onClick={async()=>{setWorkAccessBusy(true);setWorkError('');try{const {url}=await api.adminWorkAccessLink(password,selectedWork.id,'owner');setWorkOwnerLink(url);}catch(e){setWorkError(e instanceof Error?e.message:'Не удалось создать приглашение');}finally{setWorkAccessBusy(false);}}}>Пригласить владельца</button></div>
              {workOwnerLink&&<div className="mt-3 grid gap-2"><label className="text-sm">Одноразовая ссылка владельца (7 дней)<input className="mt-1 block w-full rounded border border-slate-600 bg-slate-950 p-2" value={workOwnerLink} readOnly onFocus={e=>e.target.select()}/></label><button type="button" className="rounded border border-slate-600 p-2 text-sm" onClick={()=>void navigator.clipboard.writeText(workOwnerLink).catch(()=>setWorkError('Скопируйте ссылку из поля вручную'))}>Скопировать ссылку</button></div>}
              {selectedWork.enabledModules?.includes('schedule')&&<WorkSchedulePresetAdmin key={selectedWork.id} organizationId={selectedWork.id} password={password}/>}
              <WorkManagedMembersAdmin key={selectedWork.id} organizationId={selectedWork.id} password={password}/>
              <WorkStorageQuota key={selectedWork.id} organization={selectedWork} password={password} onSaved={storageQuotaMiB=>setWorkOrganizations(prev=>prev.map(org=>org.id===selectedWork.id?{...org,storageQuotaMiB}:org))}/>
              <WorkModuleSettings key={selectedWork.id} policy={selectedWork} platform onSave={async policy=>{
                const result=await api.adminUpdateWorkModules(password,selectedWork.id,policy);
                setWorkOrganizations(prev=>prev.map(org=>org.id===selectedWork.id?{...org,...result.policy}:org));
                return result.policy;
              }}/>
              <form onSubmit={addWorkCredits} className="mt-6 flex flex-wrap items-end gap-3 border-t border-slate-700 pt-4">
                <label className="text-sm">Добавить кредитов<input type="number" min={1} max={100000} step={1}
                  value={workCredits} onChange={e=>setWorkCredits(e.target.value)}
                  className="mt-1 block w-40 rounded-md border border-slate-600 bg-slate-950 px-3 py-2"/></label>
                <button disabled={workBusy} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold hover:bg-emerald-500 disabled:opacity-50">{workBusy?'Начисляем…':'Начислить организации'}</button>
              </form>
              {workError&&<p role="alert" className="mt-3 text-sm text-rose-300">{workError}</p>}
              <h3 className="mt-7 border-t border-slate-700 pt-4 font-semibold">Последние операции</h3>
              <div className="mt-3 max-h-80 overflow-auto space-y-2">
                {workCreditHistory.map(item=><div key={item.id} className="flex justify-between gap-3 rounded-lg bg-slate-800/50 p-2 text-xs">
                  <div><strong>{item.kind}</strong><span className="block text-slate-400">{new Date(item.createdAt).toLocaleString('ru-RU')}</span></div>
                  <span className={item.deltaMilli>=0?'text-emerald-300':'text-rose-300'}>{item.deltaMilli>=0?'+':''}{(item.deltaMilli/1000).toFixed(3)}</span>
                </div>)}
                {!workCreditHistory.length&&<p className="text-xs text-slate-500">Операций пока нет.</p>}
              </div>
            </>:<p className="text-sm text-slate-400">Выберите организацию</p>}
          </section>
        </div>}
        {workView==='users'&&<div className="grid gap-4 md:grid-cols-[320px_1fr]">
          <section className="rounded-xl border border-slate-700 bg-slate-900/70 p-3">
            <h2 className="mb-2 text-sm font-medium text-slate-300">Пользователи ({users.length})</h2>
            <div className="max-h-[60vh] space-y-2 overflow-auto pr-1">
              {users.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  disabled={subscriptionUpdating}
                  onClick={() => setSelectedUserId(user.id)}
                  className={`w-full rounded-md border p-2 text-left text-sm ${
                    selectedUserId === user.id
                      ? 'border-cyan-400 bg-cyan-500/15'
                      : 'border-slate-700 bg-slate-800/60 hover:border-slate-500'
                  }`}
                >
                  <div className="font-medium">{user.name || user.username || user.email || 'Без имени'}</div>
                  <div className="text-xs text-slate-400">Кредиты: {user.aiCredits} · тариф: {user.subscriptionPlan === 'free' ? 'без подписки' : user.subscriptionPlan.toUpperCase()}</div>
                  <div className={`mt-0.5 text-[11px] ${user.telegramLinked ? 'text-emerald-400' : 'text-slate-500'}`}>{user.telegramLinked ? 'Telegram подключён' : 'Telegram не подключён'}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-700 bg-slate-900/70 p-4">
            {selectedUser ? (
              <>
                <h2 className="text-lg font-semibold">Пользователь</h2>
                <div className="mt-2 space-y-1 text-sm text-slate-200">
                  <div>ID: {selectedUser.id}</div>
                  <div>Имя: {selectedUser.name || '—'}</div>
                  <div>Логин: {selectedUser.username || '—'}</div>
                  <div>Email: {selectedUser.email || '—'}</div>
                  <div>Текущие кредиты: {selectedUser.aiCredits}</div>
                  <div>Telegram: {selectedUser.telegramLinked ? 'подключён' : 'не подключён'}</div>
                </div>
                <div className="mt-4 rounded-xl border border-cyan-400/25 bg-slate-950/50 p-4">
                  <h3 className="font-semibold text-cyan-200">Доступ к выбору модели ИИ</h3>
                  <p className="mt-1 text-xs text-slate-400">Только профессиональный веб-интерфейс; не меняет лимиты тарифа и не открывает выбор модели автомониторинга.</p>
                  <button type="button" role="switch" aria-checked={selectedUser.professionalAiModelSelection===true} disabled={modelAccessSaving} className="my-2 rounded-md border border-cyan-400/40 px-3 py-2 text-sm" onClick={()=>void changeModelAccess(selectedUser)}>{selectedUser.professionalAiModelSelection?'Разрешён':'Запрещён'}</button>
                  {modelAccessError&&<p role="alert" className="text-sm text-red-400">{modelAccessError}</p>}
                  <h3 className="mt-3 font-semibold text-cyan-200">Управление подпиской</h3>
                  <p className="mt-1 text-xs text-slate-400">Бесплатная выдача на один календарный месяц. Без оплаты и автопродления. Тариф также используется для сегментации рассылок.</p>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div>Тариф: <strong>{PLAN_LABELS[selectedUser.subscriptionPlan] ?? selectedUser.subscriptionPlan}</strong></div>
                    <div>Статус: {activePlan(selectedUser) ? 'Активна' : selectedUser.subscriptionPlan === 'free' ? 'Нет подписки' : selectedUser.subscriptionExpiresAt ? 'Истекла' : 'Старый тариф без срока'}</div>
                    <div>Действует до: {formatAdminDate(selectedUser.subscriptionExpiresAt)}</div>
                    <div>Источник: {selectedUser.aiCreditsPeriod.startsWith('admin-subscription:') ? 'Администратор' : selectedUser.aiCreditsPeriod.startsWith('subscription:') ? 'Оплата' : '—'}</div>
                    <div>Остаток лимита: {(selectedUser.aiIncludedCreditsMilli / 1000).toLocaleString('ru-RU')}</div>
                    {activePlan(selectedUser)&&<div>Общий лимит: {((selectedUser.subscriptionAllowanceMilli||PLAN_CREDITS[selectedUser.subscriptionPlan]*1000)/1000).toLocaleString('ru-RU')} <button type="button" disabled={subscriptionUpdating} onClick={()=>void updateAllowance()} className="ml-2 rounded-md border border-cyan-400/40 px-2 py-1 text-cyan-200">Изменить лимит</button></div>}
                    {activePlan(selectedUser)&&<div className="col-span-2"><button type="button" disabled={subscriptionUpdating} onClick={()=>void resetDailyLimit()} className="rounded-md border border-cyan-400/40 px-3 py-2 text-cyan-200">Сбросить дневной лимит</button></div>}
                    <div>Бонусные: {(selectedUser.aiBonusCreditsMilli / 1000).toLocaleString('ru-RU')}</div>
                    <div>Купленные: {(selectedUser.aiPurchasedCreditsMilli / 1000).toLocaleString('ru-RU')}</div>
                  </div>
                  {selectedUser.isGuest && <p className="mt-2 text-xs text-amber-300">Гостевой аккаунт: выдача доступна после регистрации.</p>}
                  <label className="mt-3 block text-sm text-slate-200">
                    Новый тариф
                    <select value={subscriptionDraft} disabled={subscriptionUpdating} onChange={event => setSubscriptionDraft(event.target.value as AdminSubscriptionPlan)} className="mt-1 w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm">
                      <option value="free">Без подписки (отменить)</option>
                      <option value="start">Старт · 2 500 кредитов</option>
                      <option value="pro">Про · 6 000 кредитов</option>
                      <option value="max">Максимум · 13 000 кредитов</option>
                    </select>
                  </label>
                  <label className="mt-2 block text-sm text-slate-200">Причина (необязательно)
                    <input value={subscriptionReason} onChange={event => setSubscriptionReason(event.target.value)} maxLength={500} disabled={subscriptionUpdating} placeholder="Подарок, компенсация, тестирование…" className="mt-1 w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-sm"/>
                  </label>
                  <button type="button" disabled={subscriptionUpdating || (subscriptionDraft !== 'free' && selectedUser.isGuest) || (subscriptionDraft === selectedUser.subscriptionPlan && (activePlan(selectedUser) || subscriptionDraft === 'free'))}
                    onClick={() => void updateSubscriptionPlan(subscriptionDraft)}
                    className="mt-3 rounded-md bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    {subscriptionUpdating ? 'Сохранение…' : subscriptionDraft === 'free' ? 'Отменить подписку' : 'Выдать подписку бесплатно'}
                  </button>
                  {subscriptionNotice && <p role="status" className="mt-2 text-xs text-emerald-300">{subscriptionNotice}</p>}
                  <p className="mt-2 text-xs text-slate-400">Повторная выдача активного тарифа не пополняет лимит. Смена тарифа начинает новый период. Бонусные и купленные кредиты сохраняются.</p>
                  <h4 className="mt-4 border-t border-slate-700 pt-3 text-sm font-semibold">История выдач и отмен</h4>
                  {subscriptionHistoryLoading ? <p className="text-xs text-slate-400">Загрузка…</p> : subscriptionHistoryError ? <p role="alert" className="text-xs text-rose-300">{subscriptionHistoryError}</p> : !subscriptionHistory.length ? <p className="text-xs text-slate-400">Операций пока нет.</p> : (
                    <div className="mt-2 max-h-56 space-y-2 overflow-y-auto">
                      {subscriptionHistory.map(change => <div key={change.id} className="rounded-md border border-slate-700 p-2 text-xs">
                        <div className="font-semibold">{PLAN_LABELS[change.previousPlan] ?? change.previousPlan} → {PLAN_LABELS[change.nextPlan] ?? change.nextPlan} {change.action === 'noop' ? '(без изменений)' : ''}</div>
                        <div>{formatAdminDate(change.createdAt)} · до {formatAdminDate(change.nextExpiresAt)}</div>
                        <div>Лимит: {change.previousIncludedMilli / 1000} → {change.nextIncludedMilli / 1000}</div>
                        {change.reason && <div className="text-slate-400">{change.reason}</div>}
                      </div>)}
                    </div>
                  )}
                </div>
                <div className="mt-5 border-t border-slate-700 pt-4">
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold">Траты AI-кредитов</h3>
                      <p className="mt-1 text-xs text-slate-400">Подтверждённые списания по моделям и ИИ-инструментам.</p>
                    </div>
                    <div className="flex items-end gap-2">
                      <label className="text-xs text-slate-300">
                        Месяц выгрузки
                        <input type="month" value={creditUsageMonth} onChange={(event) => setCreditUsageMonth(event.target.value)} className="mt-1 block rounded-md border border-slate-600 bg-slate-950 px-2 py-1.5 text-sm" />
                      </label>
                      <button type="button" disabled={creditUsageExporting || !creditUsageMonth} onClick={() => void exportCreditUsage()} className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50">
                        {creditUsageExporting ? 'Выгрузка…' : 'Выгрузить Excel'}
                      </button>
                    </div>
                  </div>
                  {creditUsageStatistics?.notificationAnalysis && <div className="my-3 rounded-xl border border-slate-700 bg-slate-900 p-3 text-sm shadow-sm">
                    <div>Android · Анализ уведомлений</div>
                    <p className="my-1 text-slate-300">У пользователя за 30 дней · {creditUsageStatistics.notificationAnalysis.tokens.toLocaleString('ru-RU')} токенов</p>
                    <label>Модель для всех пользователей
                      <select className="ml-2 rounded-lg bg-slate-950 p-2" disabled={savingModel} value={creditUsageStatistics.notificationAnalysis.model}
                        onChange={async event=>{
                          const next=event.target.value;
                          setSavingModel(true);
                          try {
                            const {model}=await api.setNotificationModel(password,next);
                            setCreditUsageStatistics(old=>old?.notificationAnalysis?{...old,notificationAnalysis:{...old.notificationAnalysis,model}}:old);
                          } catch {setCreditUsageError('Не удалось сохранить модель');}
                          finally {setSavingModel(false);}
                        }}>
                        {creditUsageStatistics.notificationAnalysis.models.map(m=><option key={m}>{m}</option>)}
                      </select>
                    </label>
                  </div>}
                  <CreditUsageStats statistics={creditUsageStatistics} loading={creditUsageLoading} error={creditUsageError} />
                </div>
                <form onSubmit={addCredits} className="mt-5 flex items-end gap-3 border-t border-slate-700 pt-4">
                  <label className="text-sm">
                    Добавить кредитов
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={creditsToAdd}
                      onChange={(event) => setCreditsToAdd(event.target.value)}
                      className="mt-1 w-40 rounded-md border border-slate-600 bg-slate-950 px-3 py-2 outline-none ring-cyan-400 focus:ring-2"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={updating}
                    className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {updating ? 'Сохранение...' : 'Начислить'}
                  </button>
                </form>
              </>
            ) : (
              <p className="text-sm text-slate-300">Выберите пользователя слева.</p>
            )}
          </section>
        </div>}
      </div>
    </main>
  );
}

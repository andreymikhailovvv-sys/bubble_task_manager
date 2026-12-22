import { calendarInstant } from './lib/testPageCalendar';
import { renderAiContentBlocks } from './components/AiCodeBlocks';
import { ModuleSwitcher } from './components/PlannerNavigation';
import { plannerModuleHref } from './lib/plannerWorkspaceMode';
import { announceEconomicOperation, FINANCIAL_MASCOT_EVENT, type FinancialMascotMode } from './components/EconomicMoneyGesture';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent, type CSSProperties } from 'react';
import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, BookOpen, Check, ChevronDown, ChevronRight, ChevronUp, CircleDollarSign, CreditCard, Landmark, LayoutDashboard, Loader2, MessageCircle, Paperclip, Mic, Pencil, Plus, Send, Settings2, Sparkles, Trash2, WalletCards, X } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import ModuleRail from './components/ModuleRail';
import { PlanikMascot } from './components/PlanikMascot';
import { MascotIdentityContext, useMascotSurface } from './components/MascotPresence';
import { useMascotWardrobe, MascotWardrobeDialog, MascotWardrobeTrigger } from './components/MascotWardrobe';
import { BulkEconomicCategoryProposals,isBulkEconomicCategoryBatch } from './components/BulkEconomicCategoryProposals';
import { EconomicAiProposalCard, type EconomicAiProposal } from './components/EconomicAiProposalCard';
import { askEconomicStream, ECONOMIC_ACCEPTED_FILE_TYPES, validateEconomicFiles, type EconomicAssistantStage } from './lib/economicAssistantStream';
// Load the existing Planik transcription dialog only when Economic chat opens.
const EconomicVoiceInput = lazy(() => import('./components/VoiceInputButton').then(m => ({ default: m.VoiceInputButton })));

import { loadThemePreference, resolveThemeMode } from './lib/autoTheme';
import { annuityEstimate, formatMinorRub as money, minorToRublesInput as inputMoney, rublesToMinor as parseMoney, groupMoneyInput, calculateMoneyInput, isMoneyExpression, moneyCalculationPreview, readEconomicPositions } from './lib/economicMoney';
import { formatCreditsSpent } from './lib/credits';
import { api, type CurrentUser } from './lib/api';
import './EconomicApp.css';
import EconomicReport from './EconomicReport';
import { TaskRecurrenceConfigurator, type RecurrenceDraftFields } from './components/TaskRecurrenceConfigurator';
import { defaultEconomicRecurrence } from './lib/recurrenceSchedule';
import { useScrollFade } from './hooks/useScrollFade';

type Kind = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'DEBT_BORROWED' | 'DEBT_LENT' | 'DEBT_REPAID' | 'DEBT_RETURNED';
type Section = 'overview' | 'accounts' | 'operations' | 'debts' | 'categories' | 'report';
type Dialog = { kind: 'account' | 'operation' | 'debt' | 'loan' | 'category' | 'payment'; id?: string } | null;
type Account = { id: string; name: string; isPrimary: boolean; currency: string; openingBalanceMinor: string; balanceMinor: string; accountType: 'STANDARD' | 'CREDIT_CARD'; creditLimitMinor: string | null };
type Operation = { id: string; kind: Kind; amountMinor: string; title: string; note: string | null; category: string | null; sourceAccountId: string; targetAccountId: string | null; occurredAt: string; debtId: string | null; loanId?: string | null; debtPhase: string | null; isAdjustment: boolean; positionsJson?: string; calculation?: string | null; recurrenceJson?: Record<string, unknown> | null };
type Debt = { id: string; direction: 'OWE' | 'OWED_TO_ME'; counterparty: string; amountMinor: string; paidMinor: string; postedToAccount: boolean; accountId: string | null; dueAt: string | null; note: string | null; isClosed: boolean };
type Loan = { id: string; name: string; lender: string | null; principalMinor: string; paidMinor: string; monthlyPaymentOverrideMinor: string | null; paymentDate: string | null; remindersEnabled: boolean; annualRateBps: number; termMonths: number; startDate: string; isClosed: boolean };
type EconomicUser = { id: string; name: string | null; username: string | null; timeZone: string | null; telegramLinked: boolean };
type Category = { id: string; name: string; kind: 'INCOME' | 'EXPENSE' };
type ChatMessage = { id: string; role: string; content: string; createdAt: string; creditsSpentMilli?: number; inputTokens?: number; outputTokens?: number; attachmentNames?: string[]; proposals?: EconomicAiProposal[] };
type Snapshot = {
  accounts: Account[]; recent: Operation[]; debts: Debt[]; loans: Loan[]; categories: Category[];
  assistantMessages: ChatMessage[];
  totals: { balanceMinor: string; monthIncomeMinor: string; monthExpenseMinor: string; operationCount: number;
    topExpenseCategory: string | null; topExpenseCategoryMinor: string };
};
const baseCategories: Record<'INCOME' | 'EXPENSE', string[]> = {
  INCOME: ['Зарплата', 'Подработка', 'Бизнес', 'Подарки', 'Проценты', 'Другое'],
  EXPENSE: ['Продукты', 'Кафе и рестораны', 'Транспорт', 'Жильё', 'Покупки', 'Здоровье', 'Развлечения', 'Путешествия', 'Образование', 'Другое']
};
const toDateInput = (value?: string | null) => value ? new Date(value).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
const dateLabel = (value?: string | null) => value ? new Date(value).toLocaleDateString('ru-RU') : 'Без даты';
const kindLabel: Record<Kind, string> = {
  INCOME: 'Доход', EXPENSE: 'Расход', TRANSFER: 'Перевод',
  DEBT_BORROWED: 'Получено в долг', DEBT_LENT: 'Выдано в долг',
  DEBT_REPAID: 'Погашение долга', DEBT_RETURNED: 'Вернули долг'
};
const creditKinds = new Set<Kind>(['INCOME', 'DEBT_BORROWED', 'DEBT_RETURNED']);
const debitKinds = new Set<Kind>(['EXPENSE', 'DEBT_LENT', 'DEBT_REPAID']);
const wholeRubles = (minor: string) => {
  const amount = BigInt(minor || '0');
  const rounded = amount < 0n ? -((-amount + 50n) / 100n) : (amount + 50n) / 100n;
  return rounded.toLocaleString('ru-RU') + ' ₽';
};
const sectionTitles: Record<Section, string> = {
  overview: 'Обзор', accounts: 'Счета', operations: 'Операции', debts: 'Долги и кредиты', categories: 'Категории', report: 'Отчёт'
};
const nav: Array<{ section: Section; icon: typeof WalletCards }> = [
  { section: 'overview', icon: LayoutDashboard }, { section: 'report', icon: CircleDollarSign },
  { section: 'accounts', icon: WalletCards }, { section: 'operations', icon: ArrowRightLeft }, { section: 'debts', icon: BookOpen },
  { section: 'categories', icon: Settings2 }
];

async function economicRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api/economic' + path, {
    method, credentials: 'include', cache: 'no-store',
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const result = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || 'Не удалось выполнить запрос');
  return result;
}
const loanFigures = (loan: Loan) => annuityEstimate(loan);
const repaymentPercent = (paid: string, total: string) => {
  const amount = BigInt(paid), expected = BigInt(total);
  return expected <= 0n ? 0 : Math.min(100, Math.max(0, Number(amount * 1000n / expected) / 10));
};
function RepaymentProgress({ paid, total }: { paid: string; total: string }) {
  const percent = repaymentPercent(paid, total);
  return <div className="econ-payment-progress">
    <div className="econ-progress-caption"><span>Внесено {money(paid)} из {money(total)}</span><strong>{percent.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%</strong></div>
    <div className="econ-progress-track" role="progressbar" aria-label="Прогресс погашения" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <div className="econ-progress-fill" style={{ width: percent + '%' }} />
    </div>
  </div>;
}

function EconomicMascot({ onClick, onHover, onLeave, active, busy, progress, skinId, onOpenWardrobe, modal, arrivalKey }: {
  onClick: () => void; onHover: () => void; onLeave: () => void; active: boolean; busy: boolean; progress: string | null; skinId:string; onOpenWardrobe:()=>void; modal:boolean; arrivalKey:number;
}) {
  return <div className="mascot-wardrobe-anchor econ-mascot-dressing" data-managed-mascot-launcher="economic" data-mascot-surface={modal?'modal':'workspace'} onPointerEnter={event => { if (event.pointerType === 'mouse') onHover(); }} onPointerLeave={event => { if (event.pointerType === 'mouse') onLeave(); }}><button className={'econ-mascot ' + (active ? 'active' : '')}
    type="button" onClick={event => { if (event.detail > 0 && window.matchMedia('(hover: hover) and (pointer: fine)').matches) onHover(); else onClick(); }}
    aria-label={active ? 'Закрыть помощника Экономыч AI' : 'Открыть помощника Экономыч AI'}
    aria-expanded={active} aria-controls="econ-assistant-dialog">
    <PlanikMascot variant="economic" size="launcher" busy={busy} progress={progress} skinId={skinId} arrivalKey={arrivalKey} />
    <span className="econ-mascot-pulse" aria-hidden="true" />
  </button><MascotWardrobeTrigger onClick={onOpenWardrobe}/></div>;
}

export default function EconomicApp({ mobile = false, embeddedInMiniApp = false, themeOverride, mobileSafeTop = 0, mobileSafeBottom = 0, proposalObject }: {
  mobile?: boolean; embeddedInMiniApp?: boolean; themeOverride?: 'light' | 'dark'; mobileSafeTop?: number; mobileSafeBottom?: number; proposalObject?: {kind:string;id:string;serial:number}|null;
}) {
  const [user, setUser] = useState<EconomicUser | null>(null);
  const wardrobe = useMascotWardrobe(user?.id);
  const mascotSurface = useMascotSurface(!mobile && Boolean(user));
  const selectedEconomicSkin = wardrobe.rendered('economic');
  const [mobileFinanceMode,setMobileFinanceMode]=useState<FinancialMascotMode|null>(null);
  useEffect(()=>{if(!mobile)return;let timer=0;const listener=(event:Event)=>{const mode=(event as CustomEvent).detail;if(mode!=='income'&&mode!=='expense')return;window.clearTimeout(timer);setMobileFinanceMode(mode);timer=window.setTimeout(()=>setMobileFinanceMode(null),4200);};window.addEventListener(FINANCIAL_MASCOT_EVENT,listener);return()=>{window.clearTimeout(timer);window.removeEventListener(FINANCIAL_MASCOT_EVENT,listener);};},[mobile]);
  const mascotIdentity = useMemo(() => mobile ? null : ({variant:'economic' as const,skinId:selectedEconomicSkin}), [mobile,selectedEconomicSkin]);
  const [appearance, setAppearance] = useState<'light' | 'dark'>('dark');
  const effectiveAppearance = themeOverride ?? appearance;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [section, setSection] = useState<Section>('overview');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [closedOpen, setClosedOpen] = useState(false);
  const [bannerHidden, setBannerHidden] = useState(false);
  const [reportRevision, setReportRevision] = useState(0);
  const [form, setForm] = useState<Record<string, string>>({});
  const [repeatOperation, setRepeatOperation] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceDraftFields>({});
  const formScrollRef = useRef<HTMLDivElement>(null);
  const scrollToRepeatRef = useRef(false);
  const [miniappNavHeight, setMiniappNavHeight] = useState<number | null>(null);
  useScrollFade(formScrollRef, !!dialog);
  useLayoutEffect(() => {
    if (!embeddedInMiniApp) return;
    const nav = document.querySelector<HTMLElement>('.miniapp-shell .miniapp-bottom-navigation');
    if (!nav) return;
    const measure = () => {
      const height = nav.getBoundingClientRect().height;
      if (height > 0) setMiniappNavHeight(height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [embeddedInMiniApp, mobileSafeBottom]);
  useLayoutEffect(() => {
    if (dialog?.kind !== 'operation' || !repeatOperation || !scrollToRepeatRef.current) return;
    scrollToRepeatRef.current = false;
    const node = formScrollRef.current;
    if (!node) return;
    const frame = requestAnimationFrame(() => node.scrollTo({
      top: node.scrollHeight,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    }));
    return () => cancelAnimationFrame(frame);
  }, [dialog, repeatOperation]);
  const [positions, setPositions] = useState<Array<{name:string; amount:string}>>([]);
  const [adjustmentNotice, setAdjustmentNotice] = useState('');
  useEffect(() => { if (!adjustmentNotice) return; const timer = window.setTimeout(() => setAdjustmentNotice(''), 5000); return () => window.clearTimeout(timer); }, [adjustmentNotice]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [capabilitiesOpen,setCapabilitiesOpen]=useState(false);
  // A short grace period bridges the space between the floating mascot and
  // the chat. Entering either cancels the same pending close.
  const assistantCloseTimer = useRef<number | null>(null);
  const cancelAssistantClose = useCallback(() => {
    if (assistantCloseTimer.current !== null) window.clearTimeout(assistantCloseTimer.current);
    assistantCloseTimer.current = null;
  }, []);
  const openAssistant = useCallback(() => {
    cancelAssistantClose();
    setAssistantOpen(true);
  }, [cancelAssistantClose]);
  const closeAssistant = useCallback(() => {
    cancelAssistantClose();
    setAssistantOpen(false);
  }, [cancelAssistantClose]);
  const scheduleAssistantClose = useCallback(() => {
    cancelAssistantClose();
    if(capabilitiesOpen)return;
    assistantCloseTimer.current = window.setTimeout(() => {
      assistantCloseTimer.current = null;
      setAssistantOpen(false);
    }, 220);
  }, [cancelAssistantClose,capabilitiesOpen]);
  useEffect(() => cancelAssistantClose, [cancelAssistantClose]);
  const toggleAssistant = useCallback(() => {
    cancelAssistantClose();
    setAssistantOpen(previous => !previous);
  }, [cancelAssistantClose]);
  const [showCreditCost, setShowCreditCost] = useState(false);
  useEffect(() => {
    if (!assistantOpen) return;
    let alive = true;
    setShowCreditCost(false);
    void api.getMe().then(({ user }) => { if (alive) setShowCreditCost(!user.subscriptionLimit); }).catch(() => undefined);
    return () => { alive = false; };
  }, [assistantOpen]);
  const [assistantQuestion, setAssistantQuestion] = useState('');
  const composerRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const node = composerRef.current; if (!node) return; node.style.height = 'auto'; node.style.height = Math.min(130, Math.max(40, node.scrollHeight + 2)) + 'px'; }, [assistantQuestion, assistantOpen]);
  const [creditProfile, setCreditProfile] = useState<CurrentUser | null>(null);
  const creditOwner = user?.id;
  useEffect(() => { if (mobile || !creditOwner) return; let stopped = false, running = false; const refresh = async () => { if (running || document.visibilityState !== 'visible') return; running = true; try { const {user: profile} = await api.getMe(); if (!stopped && profile.id === creditOwner) setCreditProfile(profile); } catch { /* Retry on next refresh */ } finally { running = false; } }; void refresh(); const timer = window.setInterval(refresh, 60_000); window.addEventListener('focus',refresh); return () => { stopped = true; window.clearInterval(timer); window.removeEventListener('focus',refresh); }; }, [mobile,creditOwner]);
  const creditLimit = creditProfile?.id === creditOwner ? creditProfile?.subscriptionLimit : null;
  const dailyRemaining = creditLimit ? creditLimit.daily?.remainingPercent ?? 100-creditLimit.usedPercent : null;
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [assistantStage, setAssistantStage] = useState<EconomicAssistantStage | 'reading_files' | 'refreshing_finances' | null>(null);
  const [assistantError, setAssistantError] = useState('');
  const [assistantFiles, setAssistantFiles] = useState<File[]>([]);
  const [economicAutoApply, setEconomicAutoApply] = useState(false);
  // User's preference is stored on User.economicAiAutoApply, not browser
  // localStorage. Read it after opening and sync across all action chips.
  useEffect(() => {
    if(!assistantOpen)return;
    let alive=true;
    void fetch('/api/economic/assistant/preferences',{credentials:'include',cache:'no-store'})
      .then(async response=>{
        const data=await response.json() as {autoApply?:boolean};
        if(response.ok&&alive)setEconomicAutoApply(data.autoApply===true);
      }).catch(()=>undefined);
    return()=>{alive=false;};
  },[assistantOpen]);
  const changeEconomicAutoApply=async(next:boolean)=>{
    const response=await fetch('/api/economic/assistant/preferences',{
      method:'PUT',credentials:'include',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({autoApply:next})
    });
    const data=await response.json().catch(()=>({})) as {autoApply?:boolean;error?:string};
    if(!response.ok)throw new Error(data.error||'Не удалось сохранить настройку.');
    setEconomicAutoApply(data.autoApply===true);
  };
  const assistantScrollRef = useRef<HTMLDivElement>(null);
  const assistantFilePickerRef = useRef<HTMLInputElement>(null);
  const assistantPendingRef = useRef(false);
  // Optimistic messages appear before network work, so scroll before browser
  // paint. Also keep the live stage and final reply visible at the bottom.
  useLayoutEffect(() => {
    if (!assistantOpen) return;
    const node = assistantScrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [assistantOpen, snapshot?.assistantMessages.length, assistantBusy, assistantStage, assistantError]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [operationTotals,setOperationTotals]=useState<{receivedMinor:string;spentMinor:string;netMinor:string}|null>(null);
  const operationRequestRef=useRef(0);

  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [operationsBusy, setOperationsBusy] = useState(false);
  const [kindFilter, setKindFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [dateFrom,setDateFrom]=useState('');
  const [dateTo,setDateTo]=useState('');
  const activeFilterCount=[kindFilter,accountFilter,categoryFilter,dateFrom||dateTo].filter(Boolean).length;
  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategorySaving, setNewCategorySaving] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    try { setBannerHidden(localStorage.getItem('btm:' + user.id + ':economic-banner-hidden') === '1'); }
    catch { setBannerHidden(false); }
  }, [user?.id]);
  const setBannerVisibility = (hidden: boolean) => {
    setBannerHidden(hidden);
    if (user?.id) try { localStorage.setItem('btm:' + user.id + ':economic-banner-hidden', hidden ? '1' : '0'); } catch { /* Private mode */ }
  };
  useEffect(() => {
    if (!addMenuOpen) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && !target.closest('.econ-create-menu, .econ-add-global, .econ-mobile-add-fab')) setAddMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside, true);
    return () => document.removeEventListener('pointerdown', closeOutside, true);
  }, [addMenuOpen]);
  useEffect(() => {
    if (!filtersOpen) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && !target.closest('.econ-filters-control')) setFiltersOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside, true);
    const closeOnEscape=(event: globalThis.KeyboardEvent)=>{if(event.key==='Escape')setFiltersOpen(false);};
    document.addEventListener('keydown',closeOnEscape);
    return ()=>{
      document.removeEventListener('pointerdown',closeOutside,true);
      document.removeEventListener('keydown',closeOnEscape);
    };
  }, [filtersOpen]);
  const snapshotRequestRef=useRef(0);
  const refresh = useCallback(async () => {
    const requestId=++snapshotRequestRef.current;
    const fresh=await economicRequest<Snapshot>('/snapshot');
    if(requestId!==snapshotRequestRef.current)return;
    setSnapshot(fresh);
    setReportRevision(value => value+1);
  }, []);
  useEffect(() => {
    if (!assistantOpen || !user?.id) return;
    const timer = window.setInterval(() => { void refresh().catch(() => undefined); }, 15000);
    return () => window.clearInterval(timer);
  }, [assistantOpen, user?.id, refresh]);
  // Native Android pager keeps WebView warm while other tabs are open.
  // Re-read finance when its tab becomes active, including proposals prepared
  // by the general AI voice widget while the finance tab was out of view.
  useEffect(() => {
    if(!user?.id)return;
    const activated=()=>{void refresh().catch(()=>undefined)};
    window.addEventListener('economic-activate',activated);
    return ()=>window.removeEventListener('economic-activate',activated);
  },[user?.id,refresh]);

  useEffect(() => {
    let alive = true;
    document.title = 'Экономыч AI';
    void (async () => {
      try {
        const [response, data] = await Promise.all([
          economicRequest<{ user: EconomicUser }>('/session'),
          economicRequest<Snapshot>('/snapshot')
        ]);
        if (alive) { setUser(response.user); setSnapshot(data); }
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : 'Сервис недоступен');
      } finally {
        if (alive) {
          setLoading(false);
          window.requestAnimationFrame(() => document.getElementById('economic-boot-splash')?.remove());
        }
      }
    })();
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!user?.id) return;
    const synchronize = () => {
      const saved = loadThemePreference(localStorage, 'btm:' + user.id + ':theme-mode');
      const timeZone = user.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow';
      setAppearance(resolveThemeMode(saved, timeZone, new Date()));
    };
    synchronize();
    const timer = window.setInterval(synchronize, 60_000);
    window.addEventListener('storage', synchronize);
    return () => { window.clearInterval(timer); window.removeEventListener('storage', synchronize); };
  }, [user?.id, user?.timeZone]);
  // The user may connect the Telegram bot in another tab; refresh the
  // integration status without reloading the entire financial snapshot.
  useEffect(() => {
    if (!user?.id) return;
    const checkConnection = () => {
      void economicRequest<{ user: EconomicUser }>('/session')
        .then(result => { if (result.user.id === user.id) setUser(result.user); })
        .catch(() => undefined);
    };
    window.addEventListener('focus', checkConnection);
    return () => window.removeEventListener('focus', checkConnection);
  }, [user?.id]);

  const loadOperations = useCallback(async (append = false, cursor?: string | null) => {
    const requestId=++operationRequestRef.current;
    setOperationsBusy(true);
    // Preserve the visible list while the new filtered data loads: clearing it
    // here collapses the page and causes the viewport to jump.
    try {
      const params = new URLSearchParams();
      if (kindFilter) params.set('kind', kindFilter);
      if (accountFilter) params.set('accountId', accountFilter);
      if (categoryFilter) params.set('category', categoryFilter);
      if(dateFrom&&dateTo&&dateFrom>dateTo)throw new Error('Дата начала позже даты окончания');
      const zone=user?.timeZone||'Europe/Moscow';
      if(dateFrom)params.set('from',calendarInstant(dateFrom+'T00:00',zone));
      if(dateTo){const day=new Date(dateTo+'T00:00:00Z');day.setUTCDate(day.getUTCDate()+1);params.set('until',calendarInstant(day.toISOString().slice(0,10)+'T00:00',zone));}
      if (append && cursor) params.set('cursor', cursor);
      const response = await economicRequest<{ operations: Operation[]; nextCursor: string | null; totals:{receivedMinor:string;spentMinor:string;netMinor:string} }>('/operations?' + params.toString());
      if(requestId!==operationRequestRef.current)return;
      setOperationTotals(response.totals);
      setOperations(prev => append ? prev.concat(response.operations) : response.operations);
      setNextCursor(response.nextCursor);
    } catch (cause) { if(requestId===operationRequestRef.current)setError(cause instanceof Error ? cause.message : 'Не удалось загрузить операции'); }
    finally { if(requestId===operationRequestRef.current)setOperationsBusy(false); }
  }, [kindFilter, accountFilter, categoryFilter,dateFrom,dateTo,user?.timeZone]);
  useEffect(() => { if ((section === 'operations'||section==='overview') && snapshot) void loadOperations(); }, [section, reportRevision, snapshot?.totals.operationCount, loadOperations]);

  const formSet = (key: string, value: string) => setForm(prev => ({ ...prev, [key]: ['amount','balance','paid','creditLimit','monthlyOverride'].includes(key) ? groupMoneyInput(value) : value }));
  const openDialog = (kind: NonNullable<Dialog>['kind'], item?: Account | Operation | Debt | Loan | Category) => {
    setError('');
    scrollToRepeatRef.current = false;
    setNewCategoryOpen(false);
    setNewCategoryName('');
    const fields: Record<string, string> = {};
    setPositions(kind === 'operation' ? readEconomicPositions((item as Operation | undefined)?.positionsJson).map(p => ({name:p.name,amount:inputMoney(p.amountMinor)})) : []);
    if (kind === 'operation') {
      const op = item as Operation | undefined;
      setRepeatOperation(Boolean(op?.recurrenceJson));
      setRecurrence({ recurrenceJson: op?.recurrenceJson ?? null });
      fields.kind = op?.kind || 'EXPENSE';
      fields.title = op?.title || '';
      fields.amount = op ? op.calculation || inputMoney(op.amountMinor) : '';
      fields.category = op?.category || '';
      fields.sourceAccountId = op?.sourceAccountId || snapshot?.accounts.find(a => a.isPrimary)?.id || snapshot?.accounts[0]?.id || '';
      fields.targetAccountId = op?.targetAccountId || '';
      fields.note = op?.note || '';
      fields.date = toDateInput(op?.occurredAt);
    } else if (kind === 'account') {
      const account = item as Account | undefined;
      fields.name = account?.name || '';
      fields.balance = account ? inputMoney(account.balanceMinor) : '0';
      fields.isPrimary = account?.isPrimary ? 'yes' : 'no';
      fields.accountType = account?.accountType || 'STANDARD';
      fields.creditLimit = account?.creditLimitMinor ? inputMoney(account.creditLimitMinor) : '';
    } else if (kind === 'debt') {
      const debt = item as Debt | undefined;
      fields.direction = debt?.direction || 'OWE'; fields.counterparty = debt?.counterparty || '';
      fields.amount = debt ? inputMoney(debt.amountMinor) : ''; fields.note = debt?.note || '';
      fields.date = debt?.dueAt ? toDateInput(debt.dueAt) : ''; fields.isClosed = debt?.isClosed ? 'yes' : 'no';
      fields.paid = debt ? inputMoney(debt.paidMinor) : '0';
      fields.postedToAccount = debt ? (debt.postedToAccount ? 'yes' : 'no') : 'yes';
      fields.accountId = debt?.accountId || snapshot?.accounts.find(a => a.isPrimary)?.id || snapshot?.accounts[0]?.id || '';
    } else if (kind === 'loan') {
      const loan = item as Loan | undefined;
      fields.name = loan?.name || ''; fields.lender = loan?.lender || '';
      fields.amount = loan ? inputMoney(loan.principalMinor) : '';
      fields.rate = loan ? String(loan.annualRateBps / 100).replace('.', ',') : '';
      fields.months = loan ? String(loan.termMonths) : '12';
      fields.date = toDateInput(loan?.startDate); fields.isClosed = loan?.isClosed ? 'yes' : 'no';
      fields.paid = loan ? inputMoney(loan.paidMinor) : '0';
      fields.monthlyOverride = loan?.monthlyPaymentOverrideMinor ? inputMoney(loan.monthlyPaymentOverrideMinor) : '';
      fields.paymentDate = loan?.paymentDate ? toDateInput(loan.paymentDate) : '';
      fields.remindersEnabled = loan?.remindersEnabled ? 'yes' : 'no';
    } else { fields.kind = 'EXPENSE'; fields.name = ''; }
    setForm(fields);
    setDialog({ kind, id: item?.id });
  };
  const lastProposalObject=useRef<number|null>(null);
  useEffect(()=>{
    const open=async(kind:string,id:string)=>{
      try{
        const fresh=await economicRequest<Snapshot>('/snapshot');
        const item=kind==='operation'?(await economicRequest<{operation:Operation}>('/operations/'+encodeURIComponent(id))).operation:
          kind==='account'?fresh.accounts.find(x=>x.id===id):kind==='debt'?fresh.debts.find(x=>x.id===id):kind==='loan'?fresh.loans.find(x=>x.id===id):kind==='category'?fresh.categories.find(x=>x.id===id):undefined;
        if(!item)throw new Error('Запись недоступна или удалена.');
        setSnapshot(fresh);setAssistantOpen(false);
        if(kind==='operation'||kind==='account'||kind==='debt'||kind==='loan'||kind==='category')openDialog(kind,item);
      }catch(cause){setError(cause instanceof Error?cause.message:'Не удалось открыть запись.');}
    };
    const handler=(event:Event)=>{const target=(event as CustomEvent<{kind:string;id:string}>).detail;if(!target.kind.startsWith('economic:'))return;event.preventDefault();void open(target.kind.slice(9),target.id);};
    window.addEventListener('btm:proposal-object',handler);
    if(user&&proposalObject&&lastProposalObject.current!==proposalObject.serial){lastProposalObject.current=proposalObject.serial;void open(proposalObject.kind,proposalObject.id);}
    const params=new URLSearchParams(location.search),kind=params.get('objectKind'),id=params.get('objectId');
    if(user&&kind&&id){params.delete('objectKind');params.delete('objectId');history.replaceState(null,'',location.pathname+(params.size?'?'+params:''));void open(kind,id);}
    return()=>window.removeEventListener('btm:proposal-object',handler);
  });
  const openPayment=(type:'debts'|'loans',item:Debt|Loan)=>{
    const debt=type==='debts'?item as Debt:null;
    const loan=type==='loans'?item as Loan:null;
    const remaining=BigInt(debt?.amountMinor??loanFigures(loan!).total)-BigInt(item.paidMinor);
    setError('');setForm({paymentType:type,name:debt?.counterparty??loan!.name,amount:'',
      accountId:debt?.accountId??snapshot?.accounts.find(a=>a.isPrimary)?.id??snapshot?.accounts[0]?.id??'',
      direction:debt?.direction??'OWE',remaining:remaining.toString(),paymentId:crypto.randomUUID()});
    setDialog({kind:'payment',id:item.id});
  };
  const submitDialog = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dialog || saving) return;
    const complete = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('data-complete') === 'true';
    setSaving(true); setError('');
    try {
      const idPath = dialog.id ? '/' + encodeURIComponent(dialog.id) : '';
      let path = '', payload: Record<string, unknown> = {};
      if(dialog.kind==='payment'){
        const amountMinor=parseMoney(form.amount);
        if(BigInt(amountMinor)<=0n||BigInt(amountMinor)>BigInt(form.remaining)||!form.accountId)throw new Error('Проверьте сумму платежа и счёт');
        await economicRequest('/'+form.paymentType+idPath+'/payments','POST',{amountMinor,accountId:form.accountId,paymentId:form.paymentId});
        setDialog(null);await refresh();return;
      } else if (dialog.kind === 'account') {
        path = '/accounts';
        payload = { name: form.name, balanceMinor: parseMoney(form.balance, true),
          accountType: form.accountType || 'STANDARD',
          creditLimitMinor: form.accountType === 'CREDIT_CARD' ? parseMoney(form.creditLimit) : null,
          ...(dialog.id && form.isPrimary === 'yes' && form.accountType !== 'CREDIT_CARD' ? { isPrimary: true } : {}) };
      } else if (dialog.kind === 'operation') {
        path = '/operations';
        if (repeatOperation && !recurrence.recurrenceJson) throw new Error('Настройте корректное расписание повторений');
        if (!form.sourceAccountId || (form.kind === 'TRANSFER' && (!form.targetAccountId || form.sourceAccountId === form.targetAccountId))) throw new Error('Выберите счета операции');
        payload = { kind: form.kind, title: form.title, amountMinor: calculateMoneyInput(form.amount),
          calculation: isMoneyExpression(form.amount) ? form.amount : null,
          positionsJson: JSON.stringify(positions.filter(p=>p.name.trim() || p.amount.trim()).map(p=>{ if(!p.name.trim()) throw new Error('Укажите название позиции'); return {name:p.name.trim(),amountMinor:parseMoney(p.amount,true)}; })),
          sourceAccountId: form.sourceAccountId, targetAccountId: form.kind === 'TRANSFER' ? form.targetAccountId : null,
          category: form.kind === 'TRANSFER' ? null : form.category, note: form.note || null,
          occurredAt: new Date(form.date + 'T12:00:00').toISOString(), recurrenceJson: repeatOperation ? recurrence.recurrenceJson : null };
      } else if (dialog.kind === 'debt') {
        path = '/debts';
        payload = { direction: form.direction, counterparty: form.counterparty, amountMinor: parseMoney(form.amount),
          note: form.note || null, dueAt: form.date ? new Date(form.date + 'T12:00:00').toISOString() : null,
          paidMinor: parseMoney(complete ? form.amount : form.paid || '0'), postedToAccount: form.postedToAccount === 'yes',
          accountId: form.postedToAccount === 'yes' ? form.accountId : null,
          ...(dialog.id ? { isClosed: complete || form.isClosed === 'yes' } : {}) };
      } else if (dialog.kind === 'loan') {
        path = '/loans';
        const rate = Number((form.rate || '').replace(',', '.'));
        if (!Number.isFinite(rate) || rate < 0 || rate > 1000 || !/^\d+(?:[,.]\d{1,2})?$/.test(form.rate)) throw new Error('Ставка должна быть в процентах, максимум два знака после запятой');
        payload = { name: form.name, lender: form.lender || null, principalMinor: parseMoney(form.amount),
          annualRateBps: Math.round(rate * 100), termMonths: Number(form.months),
          startDate: new Date(form.date + 'T12:00:00').toISOString(),
          paidMinor: parseMoney(form.paid || '0'),
          monthlyPaymentOverrideMinor: form.monthlyOverride.trim() ? parseMoney(form.monthlyOverride) : null,
          paymentDate: form.paymentDate ? new Date(form.paymentDate + 'T12:00:00Z').toISOString() : null,
          remindersEnabled: form.remindersEnabled === 'yes',
          ...(dialog.id ? { isClosed: complete || form.isClosed === 'yes' } : {}) };
      } else {
        path = '/categories'; payload = { kind: form.kind, name: form.name };
      }
      const result = await economicRequest<{adjustment?:{amountMinor:string;accountName:string}|null}>(path + idPath, dialog.id ? 'PATCH' : 'POST', payload);
      if(dialog.kind==='operation'&&!dialog.id)announceEconomicOperation(form.kind);
      if (result.adjustment) setAdjustmentNotice('Добавлена корректирующая операция на сумму ' + (BigInt(result.adjustment.amountMinor)>0n?'+':'') + money(result.adjustment.amountMinor) + ' на счёт ' + result.adjustment.accountName);
      setDialog(null);
      await refresh();
      if (section === 'operations') await loadOperations();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось сохранить'); }
    finally { setSaving(false); }
  };
  const createInlineCategory = async () => {
    const name = newCategoryName.trim();
    if (!name || !['INCOME', 'EXPENSE'].includes(form.kind || '')) {
      setError('Введите название категории'); return;
    }
    if (name.length > 60) { setError('Название категории слишком длинное'); return; }
    if (snapshot && [...baseCategories[form.kind as 'INCOME' | 'EXPENSE'],
        ...snapshot.categories.filter(x => x.kind === form.kind).map(x => x.name)].includes(name)) {
      formSet('category', name); setNewCategoryOpen(false); return;
    }
    setNewCategorySaving(true); setError('');
    try {
      const result = await economicRequest<{ category: Category }>('/categories', 'POST', { kind: form.kind, name });
      setSnapshot(prev => prev ? { ...prev, categories: prev.categories.concat(result.category) } : prev);
      formSet('category', result.category.name);
      setNewCategoryOpen(false); setNewCategoryName('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось добавить категорию'); }
    finally { setNewCategorySaving(false); }
  };
  const categoryInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') { event.preventDefault(); void createInlineCategory(); }
  };
  const remove = async (type: 'accounts' | 'operations' | 'debts' | 'loans' | 'categories', id: string, operation?:Operation) => {
    const message=operation?.debtPhase==='FUNDING'?'Отменить получение или выдачу долга? Связанный долг будет удалён.':(operation?.debtPhase==='SETTLEMENT'||operation?.debtPhase?.startsWith('PAYMENT:')||operation?.loanId)?'Отменить платёж? Баланс счёта и остаток обязательства будут пересчитаны.':operation?.isAdjustment?'Отменить корректировку баланса?':'Удалить запись? Это действие нельзя отменить.';
    if (!window.confirm(message)) return;
    setError('');
    try {
      await economicRequest('/' + type + '/' + encodeURIComponent(id), 'DELETE');
      await refresh();
      if (type === 'operations') await loadOperations();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Не удалось удалить запись'); }
  };
  const addAssistantFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const next = [...assistantFiles, ...Array.from(event.target.files || [])];
    event.target.value = '';
    const reason = validateEconomicFiles(next);
    if (reason) { setAssistantError(reason); return; }
    setAssistantError('');
    setAssistantFiles(next);
  };
  const sendAssistantMessage = async (text: string, files: File[] = assistantFiles) => {
    const question = text.trim();
    if ((!question && !files.length) || assistantPendingRef.current) return;
    const reason = validateEconomicFiles(files);
    if (reason) { setAssistantError(reason); return; }
    assistantPendingRef.current = true;
    setAssistantBusy(true); setAssistantStage(files.length ? 'reading_files' : 'reading_finances');
    setAssistantError(''); setError('');
    setAssistantQuestion('');
    setAssistantFiles([]);
    const pendingId = 'economic-pending:' + Date.now();
    const optimistic: ChatMessage = {
      id: pendingId, role: 'user', content: question,
      attachmentNames: files.map(f => f.name), createdAt: new Date().toISOString()
    };
    setSnapshot(prev => prev ? { ...prev, assistantMessages: [...prev.assistantMessages, optimistic] } : prev);
    // useLayoutEffect scrolls as soon as the optimistic bubble enters the DOM.
    try {
      const reply = await askEconomicStream(question, files, stage => setAssistantStage(stage));
      if (typeof reply.autoApply === 'boolean') setEconomicAutoApply(reply.autoApply);
      const recorded=reply.proposals?.find(p=>p.status==='APPLIED'&&p.entity==='operation'&&p.action==='create');
      if(recorded)announceEconomicOperation(recorded.payload?.kind);
      setAssistantStage('refreshing_finances');
      // Keep the actual answer visible if the subsequent snapshot refresh fails.
      setSnapshot(prev => prev ? { ...prev,
        assistantMessages: [...prev.assistantMessages, {
          id: 'economic-answer:' + pendingId, role: 'assistant',
          content: reply.answer, creditsSpentMilli: reply.creditsSpentMilli,
          inputTokens: reply.inputTokens, outputTokens: reply.outputTokens,
          proposals: reply.proposals ?? [],
          createdAt: new Date().toISOString()
        }] } : prev);
      try { await refresh(); }
      catch { setAssistantError('Ответ получен, но история пока не синхронизирована. Обновите страницу позже.'); }
    } catch (cause) {
      setSnapshot(prev => prev ? { ...prev,
        assistantMessages: prev.assistantMessages.filter(m => m.id !== pendingId) } : prev);
      setAssistantQuestion(question);
      setAssistantFiles(files);
      setAssistantError(cause instanceof Error ? cause.message : 'ИИ недоступен');
    } finally {
      assistantPendingRef.current = false;
      setAssistantBusy(false);
      setAssistantStage(null);
    }
  };
  const askAssistant = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendAssistantMessage(assistantQuestion);
  };
  const voiceTranscript = (spoken: string, sendImmediately: boolean) => {
    const phrase = spoken.trim();
    if (!phrase) return;
    const full = [assistantQuestion.trim(), phrase].filter(Boolean).join(' ');
    setAssistantQuestion(full);
    if (sendImmediately) void sendAssistantMessage(full);
  };
  const categories = (kind: 'INCOME' | 'EXPENSE') => Array.from(new Set([
    ...baseCategories[kind], ...(snapshot?.categories.filter(c => c.kind === kind).map(c => c.name) || [])
  ]));
  const accountName = (id: string | null) => snapshot?.accounts.find(a => a.id === id)?.name || 'Счёт';
  const resetOperationFilters=()=>{
    setKindFilter('');
    setAccountFilter('');
    setCategoryFilter('');setDateFrom('');setDateTo('');
  };
  const operationFilters=()=> <div className="econ-filters-control">
    <button type="button"
      className={'econ-filters-toggle'+(activeFilterCount?' active':'')}
      title="Фильтры операций" aria-label="Фильтры операций"
      aria-expanded={filtersOpen} aria-controls="economic-operation-filters"
      onClick={()=>setFiltersOpen(value=>!value)}>
      <Settings2 size={19}/>
      {activeFilterCount>0&&<span className="econ-filter-count">{activeFilterCount}</span>}
    </button>
    {filtersOpen&&<div id="economic-operation-filters" className="econ-filters" role="group" aria-label="Фильтры операций">
      <div className="econ-filters-popover-title">
        <strong>Фильтры операций</strong>
        <button type="button" onClick={()=>setFiltersOpen(false)} aria-label="Закрыть фильтры"><X size={16}/></button>
      </div>
      <label>Тип операции<select value={kindFilter} onChange={e=>setKindFilter(e.target.value)} aria-label="Тип операции">
        <option value="">Все типы</option><option value="EXPENSE">Расходы</option>
        <option value="INCOME">Доходы</option><option value="TRANSFER">Переводы</option>
        <option value="DEBTS">Долговые операции</option>
      </select></label>
      <div className="econ-operation-choice"><span>Счёт</span><div className="econ-operation-accounts" role="group" aria-label="Счёт">
        <button type="button" aria-pressed={!accountFilter} onClick={()=>setAccountFilter('')}>Все счета</button>
        {snapshot?.accounts.map(a=><button type="button" key={a.id} aria-pressed={accountFilter===a.id} onClick={()=>setAccountFilter(a.id)}><strong>{a.name}</strong><small>{money(a.balanceMinor)}</small></button>)}
      </div></div>
      <label>Категория<select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)} aria-label="Категория">
        <option value="">Все категории</option>
        {[...new Set([...categories('EXPENSE'),...categories('INCOME'),'Долги','Корректировка'])].map(c=><option value={c} key={c}>{c}</option>)}
      </select></label>
      <div className="econ-filter-dates"><label>Срок с<input type="date" aria-label="Начало периода" value={dateFrom} max={dateTo||undefined} onChange={e=>setDateFrom(e.target.value)}/></label><label>По<input type="date" aria-label="Конец периода" value={dateTo} min={dateFrom||undefined} onChange={e=>setDateTo(e.target.value)}/></label></div>
      <button type="button" className="econ-filters-reset" onClick={resetOperationFilters}
        disabled={!activeFilterCount}>Сбросить фильтры</button>
    </div>}
  </div>;
  const operationSummary=()=> <div className="econ-filter-totals" aria-live="polite"
    title="Денежные движения по всем совпавшим записям, без переводов между счетами">
    {operationTotals
      ? <>
        <span>Получено <strong className="INCOME">+{money(operationTotals.receivedMinor)}</strong></span>
        <span>Потрачено <strong className="EXPENSE">−{money(operationTotals.spentMinor)}</strong></span>
        <span>Итого <strong>{BigInt(operationTotals.netMinor)>0n?'+':''}{money(operationTotals.netMinor)}</strong></span>
      </>
      : <span>{operationsBusy?'Загружаем итог…':'Итог недоступен'}</span>}
  </div>;
  const operationRow = (op: Operation) => {
    const linkedDebt = op.debtId ? snapshot?.debts.find(d => d.id === op.debtId) : undefined;
    const linkedLoan=op.loanId?snapshot?.loans.find(l=>l.id===op.loanId):undefined;
    const isCredit = creditKinds.has(op.kind);
    const isDebit = debitKinds.has(op.kind);
    const operationTone = isCredit ? 'INCOME' : isDebit ? 'EXPENSE' : 'TRANSFER';
    const openOperation = () => {
      if (linkedDebt) openDialog('debt', linkedDebt);
      else if(linkedLoan)openDialog('loan',linkedLoan);
      else if (op.debtId||op.loanId) setSection('debts');
      else if (!op.isAdjustment) openDialog('operation', op);
    };
    return <div className="econ-operation-row" key={op.id} role="button" tabIndex={0}
      aria-label={(op.isAdjustment ? 'Корректировка: ' : 'Редактировать операцию: ') + op.title}
      onClick={openOperation}
      onKeyDown={event => { if(event.target !== event.currentTarget)return;
        if(event.key === 'Enter' || event.key === ' '){ event.preventDefault(); openOperation(); } }}>
      <div className={'econ-operation-icon ' + operationTone}>
        {isCredit ? <ArrowDownLeft size={19}/> : isDebit ? <ArrowUpRight size={19}/> : <ArrowRightLeft size={19}/>}
      </div>
      <div className="econ-operation-body">
        <strong>{op.title}</strong>
        <small>{dateLabel(op.occurredAt)} · {op.kind === 'TRANSFER'
          ? accountName(op.sourceAccountId) + ' → ' + accountName(op.targetAccountId)
          : (op.isAdjustment ? 'Корректировка' : kindLabel[op.kind]) + ' · ' + (op.debtId ? 'Долги · ' : op.category && !op.isAdjustment ? op.category + ' · ' : '') + accountName(op.sourceAccountId)}</small>
      </div>
      <strong className={'econ-operation-amount ' + operationTone}>
        {isCredit ? '+' : isDebit ? '−' : ''}{money(op.amountMinor)}
      </strong>
      {op.debtId||op.loanId
        ? <button className="econ-icon-button" type="button" title="Открыть обязательство" aria-label={'Открыть обязательство: ' + op.title}
            onClick={event => { event.stopPropagation(); openOperation(); }}>
            <BookOpen size={16}/></button>
        : <>
            {!op.isAdjustment && <button className="econ-icon-button" type="button" title="Редактировать" aria-label={'Редактировать ' + op.title} onClick={event => { event.stopPropagation(); openDialog('operation', op); }}><Pencil size={15}/></button>}
          </>}
      <button className="econ-icon-button econ-delete" type="button" title="Удалить" aria-label={'Удалить ' + op.title} onClick={event => { event.stopPropagation(); void remove('operations', op.id,op); }}><Trash2 size={15}/></button>
    </div>;
  };

  const debtCard = (d: Debt) => <article className={'econ-card econ-obligation ' + (d.isClosed ? 'closed' : '')} key={d.id}>
    <div className="econ-obligation-type">{d.direction === 'OWE' ? 'Я должен' : 'Мне должны'}{d.isClosed && <span className="econ-tag">Закрыт</span>}</div>
    <h3>{d.counterparty}</h3><strong>{money(d.amountMinor)}</strong>
    <p>{d.dueAt ? 'Вернуть до ' + dateLabel(d.dueAt) : 'Срок не указан'}</p>
    <p>{d.postedToAccount ? 'Учтён на счёте: ' + accountName(d.accountId) : 'Без движения по счёту'}</p>
    {d.note && <p>{d.note}</p>}
    <RepaymentProgress paid={d.paidMinor} total={d.amountMinor}/>
    <div className="econ-row-actions">
      {!d.isClosed&&<button type="button" className="econ-payment-button" onClick={()=>openPayment('debts',d)}><Plus size={15}/> {d.direction==='OWED_TO_ME'?'Получить':'Внести'}</button>}
      <button type="button" onClick={() => openDialog('debt', d)}><Pencil size={15}/> Изменить</button>
      <button type="button" onClick={() => void remove('debts', d.id)}><Trash2 size={15}/></button>
    </div>
  </article>;
  const loanCard = (l: Loan) => {
    const figures = loanFigures(l);
    const monthly = l.monthlyPaymentOverrideMinor ?? figures.monthly;
    return <article className={'econ-card econ-obligation ' + (l.isClosed ? 'closed' : '')} key={l.id}>
      <div className="econ-obligation-type">Кредит {l.isClosed && <span className="econ-tag">Закрыт</span>}</div>
      <h3>{l.name}</h3>
      <div className="econ-monthly-payment">
        <strong>{money(monthly)} <small>/ мес.</small></strong>
        <button type="button" title="Изменить ежемесячный платёж" aria-label={'Изменить ежемесячный платёж: ' + l.name}
          onClick={() => { openDialog('loan', l); window.requestAnimationFrame(() => document.getElementById('econ-monthly-override')?.focus()); }}>
          <Pencil size={15}/>
        </button>
      </div>
      <div className="econ-loan-stats">
        <span>Сумма кредита <b>{money(l.principalMinor)}</b></span>
        <span>Ставка <b>{String(l.annualRateBps / 100).replace('.', ',')}% годовых</b></span>
        <span>Срок <b>{l.termMonths} мес.</b></span>
        <span>Переплата (оценка) <b>{money(figures.overpay)}</b></span>
        <span>Всего выплат (оценка) <b>{money(figures.total)}</b></span>
      </div>
      <p>Начало: {dateLabel(l.startDate)}. {l.paymentDate ? 'Платёж: ' + new Date(l.paymentDate).getUTCDate() + '-го числа.' : 'Дата платежа не задана.'}
        {' '}Без комиссий, страховок и досрочного погашения.
      </p>
      <RepaymentProgress paid={l.paidMinor} total={figures.total}/>
      <div className="econ-row-actions">
        {!l.isClosed&&<button type="button" className="econ-payment-button" onClick={()=>openPayment('loans',l)}><Plus size={15}/> Внести</button>}
        <button type="button" onClick={() => openDialog('loan', l)}><Pencil size={15}/> Изменить</button>
        <button type="button" onClick={() => void remove('loans', l.id)}><Trash2 size={15}/></button>
      </div>
    </article>;
  };
  const obligationPreview = (item: Debt | Loan, kind: 'debt' | 'loan') => {
    const isDebt = kind === 'debt';
    const title = isDebt ? (item as Debt).counterparty : (item as Loan).name;
    const total = isDebt ? (item as Debt).amountMinor : loanFigures(item as Loan).total;
    return <button type="button" className="econ-obligation-preview" key={kind + item.id}
      onClick={() => openDialog(isDebt ? 'debt' : 'loan', item)}>
      <div className="econ-preview-top">
        {isDebt ? <BookOpen size={17}/> : <CreditCard size={17}/>}
        <span>{isDebt ? (item as Debt).direction === 'OWE' ? 'Я должен' : 'Мне должны' : 'Кредит'}</span>
      </div>
      <strong>{title}</strong>
      <small>{isDebt ? money(total) : money((item as Loan).monthlyPaymentOverrideMinor ?? loanFigures(item as Loan).monthly) + ' / мес.'}</small>
      <RepaymentProgress paid={item.paidMinor} total={total}/>
    </button>;
  };

  if (loading) return <main className={'econ-root econ-loading' + (mobile ? ' econ-mobile-workspace' : '') + (effectiveAppearance === 'light' ? ' econ-light' : '')}>
    {mobile ? <div className="econ-mobile-skeleton" aria-label="Загружаем финансовые данные">
      <div className="econ-skeleton-title"/><div className="econ-skeleton-banner"/>
      <div className="econ-skeleton-balance"/><div className="econ-skeleton-grid"><span/><span/></div>
      <div className="econ-skeleton-row"/><div className="econ-skeleton-row"/>
    </div> : <><Loader2 className="econ-spin" size={26}/> Загружаем Экономыч AI…</>}
  </main>;
  if (!snapshot || !user) return <main className={'econ-root econ-loading' + (mobile ? ' econ-mobile-workspace' : '') + (effectiveAppearance === 'light' ? ' econ-light' : '')}><h1>Экономыч AI</h1><p>{error || 'Для начала войдите в Планировыч.'}</p><a className="econ-primary-link" href={plannerModuleHref}>Вернуться в Планировыч</a></main>;

  const createOptions: Array<{kind:NonNullable<Dialog>['kind'];label:string;icon:typeof Plus}> = [
    {kind:'operation',label:'Добавить операцию',icon:ArrowRightLeft},
    {kind:'account',label:'Добавить счёт',icon:WalletCards},
    {kind:'loan',label:'Добавить кредит',icon:CreditCard},
    {kind:'debt',label:'Добавить долг',icon:BookOpen}
  ];
  const createMenu = <div className="econ-create-menu" role="menu" aria-label="Новая финансовая запись">
    {createOptions.map(({kind,label,icon:Icon})=><button key={kind} role="menuitem" type="button"
      onClick={()=>{setAddMenuOpen(false);openDialog(kind);}}><Icon size={18}/>{label}</button>)}
  </div>;
  const actions: Partial<Record<Section, () => void>> = {
    accounts: () => openDialog('account'), operations: () => openDialog('operation'),
    categories: () => openDialog('category')
  };
  return <MascotIdentityContext.Provider value={mascotIdentity}><div className={'econ-root ' + (effectiveAppearance === 'light' ? 'econ-light' : '') + (mobile ? ' econ-mobile-workspace' : '')}
    style={embeddedInMiniApp ? { '--econ-mobile-safe-bottom': mobileSafeBottom + 'px' } as CSSProperties : undefined}>
    {adjustmentNotice && createPortal(<div className="econ-adjustment-toast" role="status"><Check size={18}/><span>{adjustmentNotice}</span><button type="button" onClick={()=>setAdjustmentNotice('')} aria-label="Закрыть"><X size={17}/></button></div>,document.body)}
    {mobile && mobileFinanceMode && createPortal(<div className="econ-mobile-finance-mascot" aria-hidden="true"><PlanikMascot variant="economic" skinId={selectedEconomicSkin} previewMode={mobileFinanceMode} size="launcher"/></div>,document.body)}
    {!mobile && <ModuleRail active="economic"/>}
    <div className="econ-shell">
      {!mobile && <aside className="econ-nav">
        <div className="econ-nav-brand"><span className="econ-brand-logo"><CircleDollarSign size={25}/></span><div><strong>Экономыч AI</strong><small>Ваши финансы</small></div></div>
        <div className="econ-nav-caption">РАБОЧЕЕ ПРОСТРАНСТВО</div>
        <div className="econ-nav-links">{nav.map(({ section: value, icon: Icon }) => <button key={value} type="button" className={section === value ? 'selected' : ''} onClick={() => { setSection(value); setError(''); }}><Icon size={18}/><span>{sectionTitles[value]}</span>{section === value && <ChevronRight size={15}/>}</button>)}</div>
        <div className="econ-nav-foot"><span className="econ-avatar">{(user.name || user.username || 'П')[0].toUpperCase()}</span><div><strong>{user.name || user.username || 'Пользователь'}</strong><small>Личный бюджет · RUB</small></div></div>
      </aside>}
      <main className="econ-main">
        <header className="econ-topbar"><div><div className="econ-eyebrow">{embeddedInMiniApp ? 'ЭКОНОМЫЧ AI' : <ModuleSwitcher active="economic"/>}</div><h1>{mobile || section === 'overview' ? 'Экономыч AI' : sectionTitles[section]}</h1></div><div className="econ-top-actions">{!mobile && <a href="/?enter=1&openCredits=1" className="econ-limit-badge" aria-label="Лимиты и подписки">{dailyRemaining !== null ? <><span className="econ-limit-ring" style={{background:`conic-gradient(var(--ec-orange2) ${dailyRemaining}%, var(--ec-border) 0)`}} aria-hidden="true"/><span>Лимит {dailyRemaining}%</span></> : <><Sparkles size={16}/><span>{creditProfile?.id === creditOwner && creditProfile?.aiCredits != null ? `${creditProfile.aiCredits} кр.` : 'Лимиты'}</span></>}</a>}<button className="econ-add-global" data-economic-create-operation type="button"
  aria-label="Добавить финансовую запись" aria-expanded={addMenuOpen}
  onClick={() => setAddMenuOpen(v => !v)}><Plus size={18}/> Добавить</button>
  {addMenuOpen && !embeddedInMiniApp && createMenu}</div></header>
        {mobile && <nav className="econ-mobile-sections" aria-label="Разделы финансов">
          {nav.map(({section:value,icon:Icon})=><button type="button" key={value}
            className={section===value?'active':''}
            aria-current={section===value?'page':undefined}
            onClick={()=>{setSection(value);setError('');}}>
            <Icon size={17}/>{sectionTitles[value]}
          </button>)}
        </nav>}
        {error && <div className="econ-error" role="alert"><span>{error}</span><button type="button" aria-label="Скрыть ошибку" onClick={() => setError('')}><X size={16}/></button></div>}
        {section === 'overview' && <>
          {!bannerHidden ? <div className="econ-intro" id="econ-welcome-banner"><div><span className="econ-kicker"><span className="econ-intro-star">✦</span> Личные финансы без хаоса</span><h2>Держите деньги<br/><em>под контролем.</em></h2><p>Баланс, повседневные траты, долги и кредиты в одном спокойном пространстве.</p></div><div className="econ-intro-illustration" aria-hidden="true"><div className="econ-coin-big">₽</div><div className="econ-coin-small">₽</div><div className="econ-intro-orbit"/></div><button type="button" className="econ-intro-hide" onClick={() => setBannerVisibility(true)} aria-expanded="true" aria-label="Свернуть приветственный блок" title="Свернуть блок"><ChevronUp size={18}/></button></div>
          : <button type="button" className="econ-intro-restore" onClick={() => setBannerVisibility(false)} aria-expanded="false"><ChevronDown size={16}/> Развернуть приветственный блок</button>}
          <div className="econ-stats">
            <article className="econ-stat"><div className="econ-stat-label"><WalletCards size={18}/> Общий баланс</div><strong>{wholeRubles(snapshot.totals.balanceMinor)}</strong><small>Денежные счета без кредитного лимита</small></article>
            <article className="econ-stat"><div className="econ-stat-label"><ArrowDownLeft size={18}/> Доходы за месяц</div><strong className="econ-positive">{wholeRubles(snapshot.totals.monthIncomeMinor)}</strong><small>Без переводов между счетами</small></article>
            <article className="econ-stat"><div className="econ-stat-label"><ArrowUpRight size={18}/> Расходы за месяц</div><strong>{wholeRubles(snapshot.totals.monthExpenseMinor)}</strong><small>Без переводов между счетами</small></article>
            <article className="econ-stat"><div className="econ-stat-label"><CircleDollarSign size={18}/> Больше всего расходов</div><strong title={snapshot.totals.topExpenseCategory || undefined}>{snapshot.totals.topExpenseCategory || 'Пока нет'}</strong><small>{snapshot.totals.topExpenseCategory ? wholeRubles(snapshot.totals.topExpenseCategoryMinor) + ' за месяц' : 'Нет расходов за месяц'}</small></article>
          </div>
          {!mobile && <div className="econ-report-preview-wrap">
            <EconomicReport preview revision={reportRevision}/>
            <button type="button" className="econ-report-open" onClick={()=>setSection('report')}>Полный отчёт <ChevronRight size={16}/></button>
          </div>}
          <div className="econ-dashboard-grid">
            <section className="econ-card"><div className="econ-card-header"><div><h2>Мои счета</h2><p>Остатки с учётом всех операций</p></div><button type="button" onClick={() => setSection('accounts')}>Все счета <ChevronRight size={16}/></button></div><div className="econ-account-grid">{snapshot.accounts.slice(0, 4).map(a => <button type="button" className={'econ-mini-account ' + (a.isPrimary ? 'main' : '')} key={a.id} onClick={() => openDialog('account', a)}><WalletCards size={20}/><span>{a.name}{a.isPrimary && <small>Основной</small>}{a.accountType === 'CREDIT_CARD' && <small>Кредитная карта · лимит {money(a.creditLimitMinor || '0')}</small>}</span><strong>{money(a.balanceMinor)}</strong></button>)}</div><button className="econ-inline-add" type="button" onClick={() => openDialog('account')}><Plus size={16}/> Добавить счёт</button></section>
            {mobile && <div className="econ-report-preview-wrap econ-report-preview-grid-item">
              <EconomicReport preview collapsedByDefault revision={reportRevision}/>
              <button type="button" className="econ-report-open" onClick={()=>setSection('report')}>Полный отчёт <ChevronRight size={16}/></button>
            </div>}
            <section className="econ-card">
              <div className="econ-card-header"><div><h2>Долги и кредиты</h2><p>Платежи и прогресс погашения</p></div>
                <button type="button" onClick={() => setSection('debts')}>Все записи <ChevronRight size={16}/></button></div>
              <div className="econ-obligation-preview-list">
                {snapshot.debts.filter(x => !x.isClosed).map(d => obligationPreview(d, 'debt'))}
                {snapshot.loans.filter(x => !x.isClosed).map(l => obligationPreview(l, 'loan'))}
                {!snapshot.debts.some(d => !d.isClosed) && !snapshot.loans.some(l => !l.isClosed) &&
                  <div className="econ-empty">Активных долгов и кредитов пока нет</div>}
              </div>
              <div className="econ-quick-links">
                <button type="button" onClick={() => openDialog('debt')}><Plus size={15}/> Долг</button>
                <button type="button" onClick={() => openDialog('loan')}><Plus size={15}/> Кредит</button>
              </div>
            </section>
          </div>
          <section className="econ-card econ-recent">
            <div className="econ-card-header"><div>
              <h2>Последние операции</h2>
              <p>{snapshot.totals.operationCount?snapshot.totals.operationCount+' записей всего':'Здесь появятся доходы и расходы'}</p>
            </div><button type="button" onClick={()=>setSection('operations')}>Все операции <ChevronRight size={16}/></button></div>
            <div className="econ-operations-toolbar">{operationSummary()}{operationFilters()}</div>
            <div className={'econ-operation-results econ-recent-results'+(operationsBusy?' is-loading':'')} aria-busy={operationsBusy}>
              {operations.length?operations.slice(0,8).map(operationRow):<div className="econ-empty">{operationsBusy?'Загружаем…':'Нет операций по выбранным фильтрам'}</div>}
            </div>
            <button className="econ-recent-show-all" type="button" onClick={() => setSection('operations')}>Показать все операции <ChevronRight size={16}/></button>
          </section>
        </>}
        {section !== 'overview' && <div className="econ-section-content">
          <div className="econ-section-heading">
            <p>{section === 'accounts' ? 'Управляйте счетами и начальными остатками.' :
              section === 'operations' ? 'История доходов, расходов, переводов и долговых движений.' :
              section === 'debts' ? 'Кому вы должны, кто должен вам и платежи по кредитам.' :
              section === 'report' ? 'Доходы и расходы по категориям за выбранный период.' :
              'Создавайте свои категории доходов и расходов.'}</p>
            <div className="econ-heading-actions">
              {section === 'debts' && <>
                <button type="button" className="econ-action" onClick={() => openDialog('debt')}><Plus size={16}/> Долг</button>
                <button type="button" className="econ-action" onClick={() => openDialog('loan')}><Plus size={16}/> Кредит</button>
              </>}
              {section !== 'operations' && actions[section] && <button type="button" className="econ-action" onClick={actions[section]}>
                <Plus size={17}/> {section === 'accounts' ? 'Счёт' : 'Категория'}
              </button>}
            </div>
          </div>
          {section === 'report' && <EconomicReport revision={reportRevision}/>}
          {section === 'accounts' && <div className="econ-collection-grid">{snapshot.accounts.map(a => <article className="econ-card econ-account-detail" key={a.id} role="button" tabIndex={0} aria-label={`Настроить счёт ${a.name}`} onClick={event => { if (!(event.target as Element).closest("button,a")) openDialog("account",a); }} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); openDialog("account",a); } }}><div className="econ-card-top"><span className="econ-account-symbol">{a.accountType === 'CREDIT_CARD' ? <CreditCard size={22}/> : <Landmark size={22}/>}</span>{a.isPrimary && <span className="econ-tag">Основной</span>}</div><h3>{a.name}</h3><strong>{money(a.balanceMinor)}</strong><p>{a.accountType === 'CREDIT_CARD' ? 'Доступно из лимита ' + money(a.creditLimitMinor || '0') : 'Текущий баланс счёта'}</p><div className="econ-row-actions"><button type="button" onClick={() => openDialog('account', a)}><Pencil size={15}/> Изменить</button>{!a.isPrimary && <>{a.accountType !== 'CREDIT_CARD' && <button type="button" onClick={() => void economicRequest('/accounts/' + a.id, 'PATCH', { isPrimary: true }).then(refresh).catch(e => setError(e.message))}><Check size={15}/> Основным</button>}<button type="button" onClick={() => void remove('accounts', a.id)}><Trash2 size={15}/></button></>}</div></article>)}</div>}
          {section==='operations'&&<section className="econ-card econ-operations-list">
            <h2 className="econ-operations-heading">Последние операции</h2>
            <div className="econ-operations-toolbar">{operationSummary()}{operationFilters()}</div>
            <div className={'econ-operation-results econ-operations-results'+(operationsBusy?' is-loading':'')} aria-busy={operationsBusy}>
              {operations.length?operations.map(operationRow):<div className="econ-empty">{operationsBusy?'Загружаем…':'Нет операций по выбранным фильтрам'}</div>}
              {nextCursor&&<button className="econ-load-more" disabled={operationsBusy} type="button"
                onClick={()=>void loadOperations(true,nextCursor)}>{operationsBusy?'Загрузка…':'Показать ещё 50 операций'}</button>}
            </div>
          </section>}
          {section === 'debts' && <>
            <div className="econ-subsection-heading"><BookOpen size={19}/><h2>Долги</h2><small>{snapshot.debts.filter(d => !d.isClosed).length}</small></div>
            <div className="econ-collection-grid">
              {snapshot.debts.filter(d => !d.isClosed).map(debtCard)}
              {!snapshot.debts.some(d => !d.isClosed) && <div className="econ-empty econ-card">Активных долгов пока нет</div>}
            </div>
            <div className="econ-subsection-heading"><CreditCard size={19}/><h2>Кредиты</h2><small>{snapshot.loans.filter(l => !l.isClosed).length}</small></div>
            <div className="econ-collection-grid">
              {snapshot.loans.filter(l => !l.isClosed).map(loanCard)}
              {!snapshot.loans.some(l => !l.isClosed) && <div className="econ-empty econ-card">Активных кредитов пока нет</div>}
            </div>
            {(snapshot.debts.some(d => d.isClosed) || snapshot.loans.some(l => l.isClosed)) && <section className="econ-card econ-closed-block">
              <button type="button" className="econ-closed-toggle" aria-expanded={closedOpen} aria-controls="economic-closed-obligations" onClick={() => setClosedOpen(v => !v)}>
                <span><BookOpen size={17}/>Закрытые <small>{snapshot.debts.filter(d => d.isClosed).length + snapshot.loans.filter(l => l.isClosed).length}</small></span>
                <ChevronRight size={19} className={closedOpen ? 'expanded' : ''}/>
              </button>
              <div className="econ-closed-content" id="economic-closed-obligations" hidden={!closedOpen}>
                {snapshot.debts.some(d => d.isClosed) && <>
                  <div className="econ-subsection-heading"><BookOpen size={17}/><h3>Долги</h3></div>
                  <div className="econ-collection-grid">{snapshot.debts.filter(d => d.isClosed).map(debtCard)}</div>
                </>}
                {snapshot.loans.some(l => l.isClosed) && <>
                  <div className="econ-subsection-heading"><CreditCard size={17}/><h3>Кредиты</h3></div>
                  <div className="econ-collection-grid">{snapshot.loans.filter(l => l.isClosed).map(loanCard)}</div>
                </>}
              </div>
            </section>}
          </>}
          {section === 'categories' && <div className="econ-collection-grid">{(['EXPENSE', 'INCOME'] as const).map(kind => <section className="econ-card" key={kind}><div className="econ-card-header"><h2>{kind === 'EXPENSE' ? 'Категории расходов' : 'Категории доходов'}</h2></div><div className="econ-category-list">{categories(kind).map(name => { const custom = snapshot.categories.find(c => c.kind === kind && c.name === name); return <div key={name}><span>{name}</span>{custom ? <button type="button" title="Удалить пользовательскую категорию" onClick={() => void remove('categories', custom.id)}><Trash2 size={14}/></button> : <small>Базовая</small>}</div>; })}</div><button className="econ-inline-add" type="button" onClick={() => { openDialog('category'); setForm({ kind, name: '' }); }}><Plus size={15}/> Своя категория</button></section>)}</div>}
        </div>}
        <footer className="econ-footer">Экономыч AI · Персональные данные видны только владельцу аккаунта. RUB · Учёт вручную.</footer>
      </main>
    </div>

    {!mobile && <EconomicMascot modal={mascotSurface.modal} arrivalKey={mascotSurface.arrivalKey} active={assistantOpen} busy={assistantBusy} progress={assistantStage} skinId={wardrobe.rendered('economic')} onOpenWardrobe={wardrobe.show} onHover={openAssistant} onLeave={scheduleAssistantClose} onClick={toggleAssistant}/>}
    {wardrobe.open&&<MascotWardrobeDialog wardrobe={wardrobe} variant="economic" theme={effectiveAppearance}/>}
    {!mobile && assistantOpen && <section id="econ-assistant-dialog" className={"econ-assistant" + (mascotSurface.modal ? " econ-assistant--above-modal" : "")} role="dialog" aria-label="Экономыч AI, финансовый помощник" onPointerEnter={event => { if (event.pointerType === 'mouse') cancelAssistantClose(); }} onPointerLeave={event => { if (event.pointerType === 'mouse') scheduleAssistantClose(); }}>
      <div className="econ-assistant-head">
        <div><span className="econ-assistant-avatar">₽</span>
          <div><strong>Экономыч AI</strong><small>Финансовый помощник</small></div>
        </div>
        <button type="button" className="econ-capabilities-trigger" onClick={()=>{cancelAssistantClose();setCapabilitiesOpen(true);}}><Sparkles size={15}/> Возможности чата</button>
        <button type="button" onClick={closeAssistant} aria-label="Закрыть"><X size={18}/></button>
      </div>
      <div className="econ-assistant-body" ref={assistantScrollRef}>
        <div className="econ-insight-table">
          <table><caption>Ваши счета</caption><thead><tr><th>Счёт</th><th>Остаток</th></tr></thead>
            <tbody>{snapshot.accounts.map(a => <tr key={a.id}><td>{a.name}</td><td>{money(a.balanceMinor)}</td></tr>)}</tbody>
          </table>
        </div>
        {snapshot.assistantMessages.length === 0 &&
          <div className="econ-assistant-welcome"><MessageCircle size={21}/>
            <strong>Чем помочь с финансами?</strong>
            <p>Спросите о доходах, расходах, кредитах или способах вести бюджет. Помощник анализирует ваши данные и прикреплённые файлы. Создание и изменение финансовых записей доступны с подтверждением.</p>
          </div>}
        <div className="econ-chat-messages">
          {snapshot.assistantMessages.map(m =>
            <div key={m.id} className={'econ-chat-message ' + (m.role === 'user' ? 'mine' : 'assistant')}>
              <div className={'econ-chat-bubble ' + (m.role === 'user' ? 'mine' : 'assistant')}>
                {m.content && (m.role==='assistant'?renderAiContentBlocks(m.content,(part,key)=><span key={key}>{part}</span>):<span>{m.content}</span>)}
                {Boolean(m.attachmentNames?.length) &&
                  <div className="econ-message-files">{m.attachmentNames?.map((name,i) =>
                    <span key={name + i} title={name}><Paperclip size={12}/>{name}</span>)}</div>}
              </div>
              {m.role === 'assistant' && m.proposals && (isBulkEconomicCategoryBatch(m.proposals)?<BulkEconomicCategoryProposals proposals={m.proposals} onApplied={refresh} generalChat={false}/>:m.proposals.map(item=>
                <EconomicAiProposalCard key={item.id} initial={item}
                  autoApply={economicAutoApply}
                  onAutoApplyChange={changeEconomicAutoApply}
                  onRefresh={refresh}/>
              ))}
              {showCreditCost && m.role === 'assistant' && typeof m.creditsSpentMilli === 'number' && m.creditsSpentMilli > 0 &&
                <div className="econ-message-credits" aria-label="Стоимость ответа ИИ">
                  <Sparkles size={11}/> Потрачено: {formatCreditsSpent(m.creditsSpentMilli)}
                </div>}
            </div>
          )}
          {assistantBusy && <div className="econ-ai-progress" role="status" aria-live="polite" aria-atomic="true">
            <span className="econ-ai-progress-icon" aria-hidden="true"><Sparkles size={19} strokeWidth={2}/></span>
            <div className="econ-ai-progress-details">
              <span key={assistantStage} className="econ-ai-progress-text">{({
                reading_files: 'Подготавливаю вложения',
                reading_finances: 'Изучаю финансовые данные',
                reading_history: 'Учитываю историю диалога',
                counting_tokens: 'Подсчитываю контекст',
                forming_answer: 'Формирую ответ',
                searching_history: 'Ищу в истории переписки',
                saving_conversation: 'Сохраняю ответ',
                preparing_finances: 'Готовлю финансовые изменения',
                searching_finances: 'Ищу финансовые записи',
                applying_finances: 'Применяю подтверждённые настройки',
                refreshing_finances: 'Обновляю финансовые данные'
              } as Record<string,string>)[assistantStage || ''] || 'Анализирую запрос'}</span>
              <div key={'econ-progress-' + assistantStage} className="econ-ai-progress-track" aria-hidden="true"><span/><span/><span/></div>
            </div>
          </div>}
          {assistantError && <div className="econ-chat-error" role="alert">{assistantError}</div>}
        </div>
      </div>
      <div className="econ-chat-input-zone">
        {assistantFiles.length > 0 && <div className="econ-attachment-chips" aria-label="Выбранные вложения">
          {assistantFiles.map((file,i) => <div className="econ-attachment-chip" key={file.name + i}>
            <Paperclip size={13}/><span title={file.name}>{file.name}</span>
            <button type="button" disabled={assistantBusy} title="Убрать вложение" aria-label={'Убрать ' + file.name}
              onClick={() => setAssistantFiles(prev => prev.filter((_,index) => index !== i))}><X size={13}/></button>
          </div>)}
        </div>}
        <form className="econ-assistant-composer" onSubmit={askAssistant}>
          <input ref={assistantFilePickerRef} className="econ-hidden-file" type="file" multiple
            accept={ECONOMIC_ACCEPTED_FILE_TYPES} onChange={addAssistantFiles} aria-label="Файлы для финансового помощника"/>
          <button type="button" className="econ-attach-button" disabled={assistantBusy}
            onClick={() => assistantFilePickerRef.current?.click()} title="Прикрепить файл"
            aria-label="Прикрепить файл"><Paperclip size={17}/></button>
          <textarea ref={composerRef} aria-label="Вопрос Экономычу AI" placeholder="Спросить об операциях и бюджете"
            value={assistantQuestion} onChange={e => setAssistantQuestion(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault(); void sendAssistantMessage(assistantQuestion); } }}
            maxLength={2000} disabled={assistantBusy} rows={1}/>
          <Suspense fallback={<span className="econ-voice-placeholder" aria-hidden="true"><Mic size={16}/></span>}>
            <EconomicVoiceInput activationMode="transcription" small disabled={assistantBusy}
              onTranscript={voiceTranscript} className="econ-voice-trigger"/>
          </Suspense>
          <button type="submit" disabled={assistantBusy || (!assistantQuestion.trim() && !assistantFiles.length)}
            title="Отправить сообщение" aria-label="Отправить сообщение"><Send size={18}/></button>
        </form>
        <div className="econ-assistant-note">Стоимость рассчитывается по фактическим токенам · Голосовой ввод оплачивается отдельно</div>
      </div>
    </section>}

    {mobile && embeddedInMiniApp && !dialog && createPortal(
      <div className={'econ-root econ-mobile-create' + (effectiveAppearance === 'light' ? ' econ-light' : '')}
        style={{ '--econ-mobile-safe-bottom': mobileSafeBottom + 'px', ...(miniappNavHeight !== null ? { '--econ-miniapp-nav-height': miniappNavHeight + 'px' } : {}) } as CSSProperties}>
        {addMenuOpen && createMenu}
        <button type="button" className="econ-mobile-add-fab" aria-label="Добавить финансовую запись"
          aria-expanded={addMenuOpen} title="Добавить" onClick={() => setAddMenuOpen(v=>!v)}>
          <Plus size={27}/>
        </button>
      </div>, document.body)}
    {capabilitiesOpen&&createPortal(<div className={'econ-root econ-dialog-layer '+(effectiveAppearance==='light'?'econ-light':'')}><div className="econ-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setCapabilitiesOpen(false);}}><section className="econ-modal econ-capabilities-modal" role="dialog" aria-modal="true" aria-label="Возможности чата Экономыча"><header><div><span className="econ-eyebrow">ЭКОНОМЫЧ AI</span><h2>Возможности чата</h2></div><button type="button" aria-label="Закрыть" onClick={()=>setCapabilitiesOpen(false)}><X size={19}/></button></header><div className="econ-capabilities-grid">
    {[
      [WalletCards,'Счета и баланс','Показывает остатки, анализирует движение денег, создаёт и изменяет счета, учитывает кредитные карты.'],
      [ArrowRightLeft,'Операции','Записывает доходы, расходы и переводы, находит и изменяет существующие записи, предлагает удаление с подтверждением.'],
      [Paperclip,'Чеки и документы','Извлекает сумму, дату и позиции из чеков и скриншотов, предлагает финансовую операцию.'],
      [Settings2,'Категории','Создаёт категории и распределяет расходы, в том числе пакетно.'],
      [CircleDollarSign,'Аналитика','Отвечает на вопросы о доходах, расходах и остатках, сравнивает категории и периоды по доступным данным.'],
      [BookOpen,'Долги и кредиты','Показывает задолженность, создаёт и корректирует записи, учитывает погашение и параметры кредита.'],
    ].map(([Icon,title,desc])=>{const Glyph=Icon as typeof WalletCards;return <article key={String(title)}><Glyph size={21}/><div><strong>{String(title)}</strong><p>{String(desc)}</p></div></article>})}
    <p className="econ-form-hint">ИИ работает с записями Экономыча, а не с банковскими счетами напрямую. Проверяйте суммы и подтверждайте изменения.</p></div></section></div></div>,document.body)}
    {dialog && createPortal(<div
      className={'econ-root econ-dialog-layer ' + (effectiveAppearance === 'light' ? 'econ-light ' : '') + (mobile ? 'econ-mobile-dialog-layer ' : '') + (embeddedInMiniApp ? 'econ-miniapp-dialog-layer' : '')}
      style={embeddedInMiniApp ? { '--econ-mobile-safe-top': mobileSafeTop + 'px', '--econ-mobile-safe-bottom': mobileSafeBottom + 'px', ...(miniappNavHeight !== null ? { '--econ-miniapp-nav-height': miniappNavHeight + 'px' } : {}) } as CSSProperties : undefined}>
      <div className="econ-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !saving) setDialog(null); }}><section className={'econ-modal' + (dialog.kind === 'operation' ? ' econ-operation-modal' : dialog.kind === 'loan' ? ' econ-loan-modal econ-obligation-modal' : dialog.kind === 'debt' ? ' econ-obligation-modal' : '')} role="dialog" aria-modal="true" aria-label="Редактирование Economic"><header><div><span className="econ-eyebrow">{dialog.id ? 'РЕДАКТИРОВАНИЕ' : 'НОВАЯ ЗАПИСЬ'}</span><h2>{dialog.kind === 'operation' ? 'Операция' : dialog.kind === 'account' ? 'Счёт' : dialog.kind === 'debt' ? 'Долг' : dialog.kind === 'loan' ? 'Кредит' : dialog.kind==='payment'?'Внести платёж':'Категория'}</h2></div><button type="button" onClick={() => setDialog(null)} aria-label="Закрыть"><X size={19}/></button></header>
      <form className="econ-form" onSubmit={submitDialog}>
        <div className="econ-form-viewport">
        <div ref={formScrollRef} className="econ-form-scroll overflow-y-auto">
        {dialog.kind === 'operation' && <>
          <div className="econ-operation-choice"><span>Тип операции</span><div className="econ-operation-kind" role="group" aria-label="Тип операции">
            {([['EXPENSE','Расход'],['INCOME','Доход'],['TRANSFER','Перевод']] as const).map(([kind,label]) => <button type="button" key={kind} aria-pressed={form.kind === kind} onClick={() => { formSet('kind', kind); formSet('category', ''); setNewCategoryOpen(false); }}><span className={'econ-operation-icon ' + kind} aria-hidden="true">{kind === 'INCOME' ? <ArrowDownLeft size={16}/> : kind === 'EXPENSE' ? <ArrowUpRight size={16}/> : <ArrowRightLeft size={16}/>}</span><span>{label}</span></button>)}
          </div></div>
          <label>Название<input required maxLength={160} value={form.title} onChange={e => formSet('title', e.target.value)} placeholder="Что купили или получили"/></label>
          <label>Сумма, ₽<input required inputMode="text" value={form.amount} onChange={e => formSet('amount', e.target.value)} placeholder="0,00 или 1 000 + 200"/>
            {moneyCalculationPreview(form.amount || '') && <span className="econ-form-hint" aria-live="polite">{moneyCalculationPreview(form.amount || '')}</span>}</label>
          <div className="econ-positions">
            <strong>Позиции</strong>
            {positions.map((position,index)=><div key={index} className="econ-position-row">
              <input aria-label={'Название позиции '+(index+1)} placeholder="Название" maxLength={160} value={position.name} onChange={e=>setPositions(prev=>prev.map((p,i)=>i===index?{...p,name:e.target.value}:p))}/>
              <input aria-label={'Сумма позиции '+(index+1)} placeholder="Сумма, ₽" inputMode="decimal" value={position.amount} onChange={e=>setPositions(prev=>prev.map((p,i)=>i===index?{...p,amount:groupMoneyInput(e.target.value)}:p))}/>
              <button type="button" aria-label="Удалить позицию" onClick={()=>setPositions(prev=>prev.filter((_,i)=>i!==index))}><X size={16}/></button>
            </div>)}
            <button type="button" className="econ-inline-category-button" disabled={positions.length>=100} onClick={()=>setPositions(prev=>[...prev,{name:'',amount:''}])}><Plus size={14}/> Добавить позицию</button>
            {!!positions.length && <button type="button" className="econ-inline-category-button" onClick={()=>{try{const total=positions.reduce((sum,p)=>sum+BigInt(parseMoney(p.amount,true)),0n);if(total<=0n)throw new Error('Сумма позиций должна быть положительной');formSet('amount',inputMoney(total));setError('');}catch(cause){setError((cause as Error).message);}}}>Использовать сумму позиций</button>}
          </div>
          <div className="econ-operation-choice"><span>{form.kind === 'TRANSFER' ? 'Счёт списания' : 'Счёт'}</span>
            <div className="econ-operation-accounts" role="group" aria-label="Счёт операции">
              {snapshot.accounts.map(a => <button key={a.id} type="button" aria-pressed={a.id === form.sourceAccountId} onClick={() => { formSet('sourceAccountId', a.id); if (form.targetAccountId === a.id) formSet('targetAccountId', ''); }}><strong>{a.name}</strong><small>{money(a.balanceMinor)}</small></button>)}
            </div>
          </div>
          {form.kind === 'TRANSFER' && <div className="econ-operation-choice"><span>Счёт зачисления</span>
            <div className="econ-operation-accounts" role="group" aria-label="Счёт зачисления">
              {snapshot.accounts.filter(a => a.id !== form.sourceAccountId).map(a => <button key={a.id} type="button" aria-pressed={a.id === form.targetAccountId} onClick={() => formSet('targetAccountId', a.id)}><strong>{a.name}</strong><small>{money(a.balanceMinor)}</small></button>)}
            </div>
          </div>}
          {form.kind !== 'TRANSFER' && <div className="econ-category-controls">
            <label>Категория<select value={form.category} onChange={e => formSet('category', e.target.value)}>
              <option value="">Без категории</option>
              {categories(form.kind as 'INCOME' | 'EXPENSE').map(name => <option key={name} value={name}>{name}</option>)}
            </select></label>
            <button type="button" className="econ-inline-category-button" onClick={() => setNewCategoryOpen(v => !v)}>
              <Plus size={14}/> Новая категория
            </button>
            {newCategoryOpen && <div className="econ-inline-category-form">
              <input aria-label="Новая категория" placeholder="Название категории" maxLength={60}
                value={newCategoryName} onChange={e => setNewCategoryName(e.target.value)}
                onKeyDown={categoryInputKeyDown}/>
              <button type="button" disabled={newCategorySaving || !newCategoryName.trim()}
                onClick={() => void createInlineCategory()}>
                {newCategorySaving ? <Loader2 size={15} className="econ-spin"/> : <Check size={15}/>} Добавить
              </button>
            </div>}
          </div>}
          <label>Дата<input required type="date" value={form.date} onChange={e => formSet('date', e.target.value)}/></label>
          <label>Примечание<input maxLength={500} value={form.note} onChange={e => formSet('note', e.target.value)} placeholder="Необязательно"/></label>
          <label className="econ-repeat-check"><input type="checkbox" checked={repeatOperation} onChange={e => {
            const checked = e.target.checked;
            if (checked) {
              if (!recurrence.recurrenceJson) setRecurrence({ recurrenceJson: defaultEconomicRecurrence(form.date, user.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow') });
              scrollToRepeatRef.current = true;
            }
            setRepeatOperation(checked);
          }}/> Повторять</label>
          {repeatOperation && <div className="econ-repeat-settings">
            <TaskRecurrenceConfigurator manualOnly timeZone={user.timeZone} value={recurrence} onChange={patch => setRecurrence(previous => ({...previous, ...patch}))} onParseWithAi={() => {}} parsing={false}/>
            <small>В назначенное время придёт чип. Операция будет записана только после подтверждения.</small>
          </div>}
        </>}
        {dialog.kind === 'account' && <>
          <label>Название счёта<input required maxLength={60} value={form.name} onChange={e=>formSet('name',e.target.value)} placeholder="Наличные, карта, накопления"/></label>
          <label>Тип счёта<select value={form.accountType || 'STANDARD'} onChange={e=>formSet('accountType',e.target.value)}>
            <option value="STANDARD">Денежный счёт</option><option value="CREDIT_CARD">Кредитная карта</option>
          </select></label>
          {form.accountType === 'CREDIT_CARD' && <label>Кредитный лимит, ₽<input required inputMode="decimal"
            value={form.creditLimit || ''} onChange={e=>formSet('creditLimit',e.target.value)} placeholder="100 000"/></label>}
          <label>{form.accountType === 'CREDIT_CARD'?'Доступный остаток лимита, ₽':'Баланс, ₽'}
            <input required inputMode="decimal" value={form.balance} onChange={e=>formSet('balance',e.target.value)}/></label>
          {dialog.id && form.isPrimary !== 'yes' && form.accountType !== 'CREDIT_CARD' &&
            <label>Статус<select value={form.isPrimary} onChange={e=>formSet('isPrimary',e.target.value)}>
              <option value="no">Дополнительный</option><option value="yes">Сделать основным</option>
            </select></label>}
          <p className="econ-form-hint">При изменении остатка создаётся корректирующая операция, видимая в истории и исключённая из обычных доходов и расходов. Расходы по кредитной карте уменьшают доступный лимит.</p>
        </>}
        {dialog.kind === 'debt' && <>
          <label>Направление<select value={form.direction} onChange={e => formSet('direction', e.target.value)}>
            <option value="OWE">Я получил деньги в долг</option>
            <option value="OWED_TO_ME">Я дал деньги в долг</option>
          </select></label>
          <label>Кому или кто<input required maxLength={100} list="econ-known-counterparties"
            value={form.counterparty} onChange={e => formSet('counterparty', e.target.value)}
            placeholder="Имя человека или организация"/>
            <datalist id="econ-known-counterparties">{Array.from(new Set(snapshot.debts.map(d => d.counterparty.trim())
              .filter(Boolean))).sort((a,b) => a.localeCompare(b,'ru'))
              .map(name => <option key={name} value={name}/>)}</datalist>
          </label>
          <label>Сумма долга, ₽<input required inputMode="decimal" value={form.amount} onChange={e => formSet('amount', e.target.value)}/></label>
          <label className="econ-checkbox-row"><input type="checkbox" checked={form.postedToAccount === 'yes'}
              onChange={e => formSet('postedToAccount', e.target.checked ? 'yes' : 'no')}/>
            <span>Зачислить долг на счёт {form.direction === 'OWED_TO_ME' ? '(списать при выдаче)' : ''}</span>
          </label>
          {form.postedToAccount === 'yes' && <div className="econ-operation-choice"><span>Счёт для учёта долга</span>
            <div className="econ-operation-accounts" role="group" aria-label="Счёт для учёта долга">
              {snapshot.accounts.map(a => <button type="button" key={a.id} aria-pressed={a.id===form.accountId} onClick={()=>formSet('accountId',a.id)}><strong>{a.name}</strong><small>{money(a.balanceMinor)}</small></button>)}
            </div>
          </div>}
          <label>Сколько уже возвращено, ₽<input required inputMode="decimal" value={form.paid} onChange={e => formSet('paid', e.target.value)}/></label>
          <label>Срок возврата (необязательно)<input type="date" value={form.date} onChange={e => formSet('date', e.target.value)}/></label>
          <label>Примечание<input maxLength={500} value={form.note} onChange={e => formSet('note', e.target.value)}/></label>
          {dialog.id && form.isClosed === 'yes' && <p className="econ-form-hint">Долг погашен</p>}
          <p className="econ-form-hint">При активном учёте долг изменяет выбранный счёт:
            {form.direction === 'OWE' ? ' полученные деньги прибавятся к балансу.' : ' выданные деньги спишутся с баланса.'}
            {' '}Возвраты учитываются отдельно и не являются доходом или расходом.
          </p>
        </>}
        {dialog.kind === 'loan' && <>
          <label>Название кредита<input required maxLength={100} value={form.name} onChange={e => formSet('name', e.target.value)} placeholder="Автокредит, ипотека…"/></label>
          <label>Банк / кредитор<input maxLength={100} value={form.lender} onChange={e => formSet('lender', e.target.value)}/></label>
          <label>Сумма кредита, ₽<input required inputMode="decimal" value={form.amount} onChange={e => formSet('amount', e.target.value)}/></label>
          <label>Сколько уже внесено, ₽<input required inputMode="decimal" value={form.paid} onChange={e => formSet('paid', e.target.value)}/></label>
          <label>Ставка, % годовых<input required inputMode="decimal" value={form.rate} onChange={e => formSet('rate', e.target.value)} placeholder="12,5"/></label>
          <label>Срок, месяцев<input required type="number" min={1} max={600} step={1} value={form.months} onChange={e => formSet('months', e.target.value)}/></label>
          <label>Ежемесячный платёж, ₽ (необязательно)
            <input id="econ-monthly-override" inputMode="decimal" value={form.monthlyOverride}
              onChange={e => formSet('monthlyOverride', e.target.value)} placeholder="Автоматический расчёт"/>
          </label>
          <p className="econ-form-hint">Оставьте поле пустым, чтобы использовать расчёт Экономыча AI.</p>
          <label>Начало кредита<input required type="date" value={form.date} onChange={e => formSet('date', e.target.value)}/></label>
          <label>Дата платежа (необязательно)<input type="date" value={form.paymentDate} onChange={e => formSet('paymentDate', e.target.value)}/></label>
          <div className="econ-reminder-row">
            <label className="econ-checkbox-row"><input type="checkbox"
              checked={form.remindersEnabled === 'yes'}
              onChange={e => formSet('remindersEnabled', e.target.checked ? 'yes' : 'no')}/>
              <span>Напоминания о платеже</span>
            </label>
            <div className="econ-tooltip-wrap">
              <button type="button" className="econ-help-button" aria-label="Как работают напоминания" aria-describedby="econ-reminder-info">?</button>
              <div id="econ-reminder-info" className="econ-tooltip-panel" role="note">
                В дату платежа придёт уведомление в телеграм-бот «Планировыч AI».
                <div className="econ-telegram-status">Статус подключения:
                  <strong>{user.telegramLinked ? 'Подключен' : 'Не подключен'}</strong>
                </div>
                {!user.telegramLinked && <a href="/?connectTelegram=1" target="_blank" rel="noopener noreferrer">
                  Подключить <ArrowUpRight size={14}/>
                </a>}
              </div>
            </div>
          </div>
          {form.remindersEnabled === 'yes' && !form.paymentDate &&
            <p className="econ-form-hint">Укажите дату платежа, чтобы включить уведомления.</p>}
          {dialog.id && form.isClosed === 'yes' && <p className="econ-form-hint">Кредит погашен</p>}
          <p className="econ-form-hint">В прогрессе учитывается плановая сумма выплат с процентами.
            Расчёт аннуитетный, ориентировочный, без комиссий, страховок и досрочного погашения.
          </p>
        </>}
        {dialog.kind==='payment'&&<>
          <div className="econ-payment-summary"><strong>{form.name}</strong><p>Осталось {money(form.remaining||'0')}</p></div>
          <label>Сумма, ₽<input required inputMode="decimal" value={form.amount} onChange={e=>formSet('amount',e.target.value)} placeholder="0,00"/></label>
          <label>{form.direction==='OWED_TO_ME'?'На какой счёт поступят деньги':'С какого счёта списать'}<select required value={form.accountId} onChange={e=>formSet('accountId',e.target.value)}><option value="">Выберите счёт</option>{snapshot.accounts.map(a=><option key={a.id} value={a.id}>{a.name} · {money(a.balanceMinor)}</option>)}</select></label>
          <p className="econ-form-hint">Платёж будет записан в журнал операций и уменьшит остаток обязательства. {form.direction==='OWED_TO_ME'?'Баланс выбранного счёта увеличится.':'Баланс выбранного счёта уменьшится.'}</p>
        </>}
        {dialog.kind === 'category' && <><label>Тип<select value={form.kind} onChange={e => formSet('kind',e.target.value)}><option value="EXPENSE">Расходы</option><option value="INCOME">Доходы</option></select></label><label>Название<input required maxLength={60} value={form.name} onChange={e => formSet('name',e.target.value)} placeholder="Например, питомцы"/></label></>}
        {error && <div className="econ-error" role="alert">{error}</div>}
        </div>
        </div>
        <div className="econ-form-actions"><button type="button" disabled={saving} onClick={() => setDialog(null)}>Отмена</button>{dialog.id && (dialog.kind === 'debt' || dialog.kind === 'loan') && form.isClosed !== 'yes' && <button type="submit" data-complete="true" disabled={saving}>Завершить</button>}<button type="submit" disabled={saving}>{saving ? <Loader2 className="econ-spin" size={17}/> : <Check size={17}/>} {dialog.kind==='payment'?'Внести':'Сохранить'}</button></div>
      </form></section></div></div>, document.body)}
  </div></MascotIdentityContext.Provider>;
}

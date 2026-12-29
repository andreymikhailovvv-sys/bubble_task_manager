import { installFormBackdropGuard } from './lib/formBackdropGuard';
import GuestRegistrationNotice from './components/GuestRegistrationNotice';
import React from 'react';
import ReactDOM from 'react-dom/client';
// Load only the selected route. The desktop workspace should not parse
// Mini App, admin and public-page code before it can show the user's tasks.
const AndroidMascot = React.lazy(() => import('./components/AndroidMascotSurface'));
const App = React.lazy(() => import('./App'));
const MiniApp = React.lazy(() => import('./MiniApp'));
const AdminPage = React.lazy(() => import('./AdminPage'));
const CodeModeLabPage = React.lazy(() => import('./CodeModeLabPage'));
const BusinessApp = React.lazy(() => import('./BusinessApp'));
const EconomicApp = React.lazy(() => import('./EconomicApp'));
const TestPage = React.lazy(() => import('./TestPage'));
const TestMainPage = React.lazy(() => import('./TestMainPage'));
const PublicPages = React.lazy(() => import('./PublicPages'));
import CookieBanner from './components/CookieBanner';
import { RatingCentralNotices } from './components/RatingCentralNotices';
const TelegramAuthPage = React.lazy(() => import('./TelegramAuthPage'));
const AuthEmailPage = React.lazy(() => import('./AuthEmailPage'))
import { api } from './lib/api';
import { isDefaultPlannerLocation, resolvePlannerWorkspaceMode } from './lib/plannerWorkspaceMode';
import { startUiPerformanceDiagnostics } from './lib/ui-performance-diagnostics';
import './styles.css';
if(!/^\/miniapp(?:\/|$)/i.test(window.location.pathname))installFormBackdropGuard();

type AppErrorBoundaryState = {
  hasError: boolean;
};

class AppErrorBoundary extends React.Component<React.PropsWithChildren, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    // A React render / lazy-chunk failure must never be hidden under the
    // static bootstrap splash, on either the personal planner or Work.
    document.documentElement.classList.remove('web-workspace-preload', 'work-workspace-preload');
    console.error('Ошибка рендера приложения', error);
    void api.reportClientError({
      source: 'error-boundary',
      message: error.message,
      stack: error.stack,
      url: window.location.href
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
          <div className="max-w-lg rounded-2xl border border-rose-500/40 bg-slate-900/80 p-4 text-center">
            <h1 className="mb-2 text-lg font-semibold">Не удалось отрисовать интерфейс</h1>
            <p className="text-sm text-slate-300">Ошибка уже отправлена в серверные логи. Обновите страницу или попробуйте позже.</p>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

window.addEventListener('error', (event) => {
  const message = event.error instanceof Error ? event.error.message : event.message;
  const stack = event.error instanceof Error ? event.error.stack : undefined;
  void api.reportClientError({
    source: 'window-error',
    message,
    stack,
    details: `${event.filename ?? 'unknown'}:${event.lineno ?? 0}:${event.colno ?? 0}`,
    url: window.location.href
  });
});

window.addEventListener('unhandledrejection', (event) => {
  const reasonText = event.reason instanceof Error ? event.reason.message : String(event.reason ?? 'Unknown rejection');
  const stack = event.reason instanceof Error ? event.reason.stack : undefined;
  void api.reportClientError({
    source: 'unhandledrejection',
    message: reasonText,
    stack,
    url: window.location.href
  });
});

// A deployment can replace hashed chunks while an older HTML is cached.
// Give that one automatic reload; a persistent failure falls through to the
// error boundary, now guaranteed to uncover the real error.
window.addEventListener('vite:preloadError', (event) => {
  const retryKey = 'btm:startup-chunk-retry';
  try {
    const lastRetry = Number(sessionStorage.getItem(retryKey) || '0');
    if (!lastRetry || Date.now() - lastRetry > 60_000) {
      sessionStorage.setItem(retryKey, String(Date.now()));
      event.preventDefault();
      window.location.reload();
    }
  } catch {
    // Restricted storage: preserve Vite's default error handling.
  }
});

const isWorkHost = window.location.hostname.toLowerCase() === 'work.planirovych.ru';
const isWorkPreview = import.meta.env.DEV && ['localhost','127.0.0.1'].includes(window.location.hostname) && window.location.pathname === '/business-preview';
const isBusinessRoute = isWorkHost || isWorkPreview;
const isMiniAppRoute = window.location.pathname.startsWith('/miniapp');
const isEconomicRoute = window.location.pathname === '/economic' || window.location.pathname === '/economic/';
// The simplified workspace also retains the historical /test-page direct link.
const isTestPageRoute = /^\/(?:test-page|test%20page)\/?$/i.test(window.location.pathname);
const isClassicTimelineFrame = isTestPageRoute && window.parent !== window && new URLSearchParams(window.location.search).get('classicTimeline') === '1';
const isTestMainPageRoute = /^\/(?:test-main-page|test%20main%20page)\/?$/i.test(window.location.pathname);
// Android embeds this SAME MiniApp frontend for pixel-identical Realtime UI.
// Runtime web uses existing authenticated session, never Telegram initData.
const isAndroidMascotRoute = window.location.pathname === '/android-mascot';
const isAndroidPlanikRoute = window.location.pathname === '/android-planik';
if (isAndroidPlanikRoute) {
  // Native Android inspects this marker without enabling a JavaScript bridge.
  // A missing marker means an older website bundle is deployed on the server.
  document.documentElement.dataset.planikAndroid = 'boot';
}
const isTelegramAuthRoute = window.location.pathname === '/telegram-auth';
const isAccountEmailRoute = window.location.pathname === '/auth/email';
const isAdminRoute = window.location.pathname === '/admin556215';
const isCodeModeLabRoute = /^\/code-mode\/?$/.test(window.location.pathname);
const isPublicRoute = window.location.pathname === '/android'
  || window.location.pathname === '/about'
  || window.location.pathname === '/legal/privacy'
  || window.location.pathname === '/legal/cookies'
  || window.location.pathname === '/legal/terms'
  || window.location.pathname === '/legal/consent'
  || window.location.pathname === '/legal/offer';
// Choose the workspace once at startup so resizing does not unmount it and lose state.
const isCompactWorkspaceViewport = window.matchMedia('(max-width: 1024px)').matches;
const isDefaultPlannerRoute = !isBusinessRoute && isDefaultPlannerLocation(window.location.pathname, window.location.search, window.location.hash);

// Reuse a single session lookup under StrictMode; preference belongs to the
// account, not the browser. The legacy deep links and embedded routes bypass this.
let initialPlannerMode: Promise<'simple'|'professional'> | undefined;
function DefaultPlannerWorkspace() {
  const [mode,setMode]=React.useState<'simple'|'professional'|null>(null);
  React.useEffect(()=>{
    let active=true;
    initialPlannerMode ??= api.getMe().then(({user})=>resolvePlannerWorkspaceMode(user.plannerWorkspaceMode)).catch(()=> 'simple' as const);
    void initialPlannerMode.then(value=>{
      if(!active)return;
      if(value==='simple')document.documentElement.classList.remove('web-workspace-preload');
      setMode(value);
    });
    return()=>{active=false;};
  },[]);
  if(mode===null)return <main className="app-shell flex min-h-screen items-center justify-center p-4" role="status">Загружаем Планировыч…</main>;
  return mode==='simple'?<TestPage/>:isCompactWorkspaceViewport?<MiniApp runtime="web"/>:<App/>;
}
// Small, opt-in-free production diagnostics for UI stalls, aggregated and
// reported only when interactions are measurably slow.
if (!isAndroidMascotRoute && !isBusinessRoute && !isPublicRoute && !isAdminRoute &&
    !isTelegramAuthRoute && !isAccountEmailRoute && !isEconomicRoute && !isTestPageRoute && !isTestMainPageRoute && !isCodeModeLabRoute) {
  startUiPerformanceDiagnostics(
    isAndroidPlanikRoute ? 'android-web'
      : isMiniAppRoute ? 'telegram'
        : isCompactWorkspaceViewport ? 'compact' : 'desktop'
  );
}
const economicParams = new URLSearchParams(window.location.search);
const isCompactEconomicViewport = window.matchMedia('(max-width: 700px)').matches;
const economicThemeOverride = economicParams.get('mobileTheme') === 'light' ? 'light' :
  economicParams.get('mobileTheme') === 'dark' ? 'dark' : undefined;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <React.Suspense fallback={<main className="app-shell flex min-h-screen items-center justify-center bg-slate-950 p-4 text-slate-200">Загружаем интерфейс…</main>}>
      {isAndroidMascotRoute ? <AndroidMascot /> : isBusinessRoute
        ? <React.Suspense fallback={<main className="min-h-screen bg-slate-950 p-8 text-slate-200">Загружаем Планировыч Work…</main>}><BusinessApp /></React.Suspense>
        : isCodeModeLabRoute
          ? <CodeModeLabPage />
        : isAdminRoute
          ? <AdminPage />
        : isTelegramAuthRoute
          ? <TelegramAuthPage />
        : isAccountEmailRoute
          ? <AuthEmailPage />
        : isEconomicRoute
          ? <EconomicApp mobile={economicParams.get('mobile') === '1' || isCompactEconomicViewport}
              themeOverride={economicThemeOverride} />
        : isClassicTimelineFrame
          ? <App timelineOnly />
        : isTestPageRoute
          ? <TestPage />
        : isTestMainPageRoute
          ? <TestMainPage />
        : isMiniAppRoute
          ? <MiniApp runtime="telegram" />
        : isAndroidPlanikRoute
          ? <MiniApp runtime="web" />
          : isPublicRoute
            ? <PublicPages />
            : isDefaultPlannerRoute
              ? <DefaultPlannerWorkspace />
              : isCompactWorkspaceViewport
              ? <MiniApp runtime="web" />
              : <App />}
      </React.Suspense>
      {!isClassicTimelineFrame && !isAndroidMascotRoute && !isAndroidPlanikRoute && !isMiniAppRoute && !isTelegramAuthRoute && !isAccountEmailRoute && !isAdminRoute && !isPublicRoute && !isCodeModeLabRoute && !isBusinessRoute && !isEconomicRoute ? <GuestRegistrationNotice/> : null}
      {!isClassicTimelineFrame && !isAndroidMascotRoute && !isAndroidPlanikRoute && !isMiniAppRoute && !isTelegramAuthRoute && !isAccountEmailRoute && !isAdminRoute && !isPublicRoute && !isCodeModeLabRoute ? <RatingCentralNotices/> : null}
      {!isClassicTimelineFrame && !isAndroidMascotRoute && !isBusinessRoute && !isMiniAppRoute && !isAndroidPlanikRoute && !isTelegramAuthRoute && !isAdminRoute && !isCodeModeLabRoute ? <CookieBanner /> : null}
    </AppErrorBoundary>
  </React.StrictMode>
);

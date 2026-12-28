export const SUBSCRIPTION_PLANS = [
  { key: 'start', name: 'Старт', creditsAmount: 2500, price: 290, amountKopecks: 29_000 },
  { key: 'pro', name: 'Про', creditsAmount: 6000, price: 590, amountKopecks: 59_000 },
  { key: 'max', name: 'Максимум', creditsAmount: 13000, price: 1290, amountKopecks: 129_000 }
] as const;

export type SubscriptionPlanKey = typeof SUBSCRIPTION_PLANS[number]['key'];
export const getSubscriptionPlanByKey = (key: string) => SUBSCRIPTION_PLANS.find((plan) => plan.key === key);

/** A prepaid term lasts one UTC calendar month, clamping the day for shorter months. */
export function subscriptionEndDate(start: Date): Date {
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 2, 0)).getUTCDate();
  return new Date(Date.UTC(year, month + 1, Math.min(start.getUTCDate(), lastDay),
    start.getUTCHours(), start.getUTCMinutes(), start.getUTCSeconds(), start.getUTCMilliseconds()));
}

export const subscriptionRank = (key: string) => SUBSCRIPTION_PLANS.findIndex(plan => plan.key === key) + 1;
const PLAN_FEATURES = {"start":["Запросы и управление задачами","Создание Word и Excel","Поиск в интернете"],"pro":["Все функции Старта","Почтовый ИИ-ассистент","Автозапись финансов и задач (Android)","Живое общение с ИИ","Набор образов для ИИ-ассистента"],"max":["Все функции Про","Создание и редактирование изображений","Telegram ИИ-ассистент","Автомониторинг задач","Расширенный набор образов для ИИ-ассистента"]} as const;
export const SUBSCRIPTION_FEATURES = Object.fromEntries(SUBSCRIPTION_PLANS.map(plan => [plan.key, [`${plan.creditsAmount.toLocaleString('ru-RU')} кредитов в месяц`, ...PLAN_FEATURES[plan.key]]])) as Record<SubscriptionPlanKey, string[]>;

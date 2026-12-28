import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type ApiError, type CreditPackKey, type CreditPurchase } from './api';

export function useCreditPurchase(options: { surface: 'web' | 'miniapp'; needsAccount?: boolean; onSucceeded: () => void | Promise<void>; openConfirmation: (url: string) => void }) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [creatingPackKey, setCreatingPackKey] = useState<CreditPackKey | null>(null);
  const [pendingPurchaseId, setPendingPurchaseId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [receiptEmail, setReceiptEmail] = useState('');
  const [isReceiptEmailRequired, setIsReceiptEmailRequired] = useState(false);
  const pollingStartedAt = useRef(0);
  const creatingRef = useRef(false);
  const purchaseAttemptRef = useRef<{ packKey: CreditPackKey; clientRequestId: string } | null>(null);

  const applyStatus = useCallback(async (purchase: CreditPurchase) => {
    if (purchase.status === 'succeeded' && purchase.credited) {
      setPendingPurchaseId(null);
      setMessage('Оплата прошла. Кредиты начислены.');
      await optionsRef.current.onSucceeded();
    } else if (purchase.status === 'canceled') {
      setPendingPurchaseId(null);
      setMessage('Платёж отменён или не завершён.');
    } else setMessage('Ожидаем подтверждения YooKassa. Если деньги списались, не оплачивайте повторно: сервис продолжит проверку автоматически.');
  }, []);

  const check = useCallback(async (purchaseId: string) => {
    try {
      const result = await api.getCreditPurchaseStatus(purchaseId);
      await applyStatus(result.purchase);
    } catch (error) {
      setMessage('Не удаётся проверить статус платежа. Если деньги списались, не оплачивайте повторно. Проверка на сервере продолжится автоматически.');
      throw error;
    }
  }, [applyStatus]);

  useEffect(() => {
    if (!pendingPurchaseId) return;
    if (!pollingStartedAt.current) pollingStartedAt.current = Date.now();
    const timer = window.setInterval(() => {
      if (Date.now() - pollingStartedAt.current > 90_000) {
        window.clearInterval(timer);
        setMessage('Подтверждение платежа задерживается. Если деньги списались, не повторяйте оплату. Сервис продолжит проверять покупку автоматически.');
        return;
      }
      void check(pendingPurchaseId).catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [check, pendingPurchaseId]);

  const createAttempt = useCallback(async (attempt: { packKey: CreditPackKey; clientRequestId: string }, email?: string) => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreatingPackKey(attempt.packKey);
    setMessage(null);
    try {
      const result = await api.createCreditPurchase({ ...attempt, clientSurface: optionsRef.current.surface, ...(email ? { receiptEmail: email } : {}) });
      setIsReceiptEmailRequired(false);
      setPendingPurchaseId(result.purchaseId);
      pollingStartedAt.current = Date.now();
      if (result.status === 'succeeded') await check(result.purchaseId);
      else if (result.confirmationUrl) optionsRef.current.openConfirmation(result.confirmationUrl);
      else setMessage('Платёж создан, но ссылка оплаты пока недоступна.');
    } catch (error) {
      const apiError = error as ApiError;
      if (apiError.code === 'PAYMENT_ACCOUNT_REQUIRED' && optionsRef.current.surface === 'web') {
        window.dispatchEvent(new CustomEvent('btm:open-auth', { detail: 'register' }));
        return;
      }
      if (apiError.code === 'RECEIPT_EMAIL_REQUIRED' || apiError.code === 'INVALID_RECEIPT_EMAIL') {
        setIsReceiptEmailRequired(true);
        setMessage('Укажите email для получения чека.');
      } else setMessage(apiError.code === 'PAYMENT_ACCOUNT_REQUIRED' ? 'Для покупки кредитов войдите или зарегистрируйтесь.' : apiError.message);
    } finally { creatingRef.current = false; setCreatingPackKey(null); }
  }, [check]);

  const start = useCallback(async (packKey: CreditPackKey) => {
    if (optionsRef.current.needsAccount) {
      window.dispatchEvent(new CustomEvent('btm:open-auth', { detail: 'register' }));
      return;
    }
    const attempt = { packKey, clientRequestId: crypto.randomUUID() };
    purchaseAttemptRef.current = attempt;
    setIsReceiptEmailRequired(false);
    await createAttempt(attempt);
  }, [createAttempt]);

  const retryWithReceiptEmail = useCallback(async () => {
    if (!purchaseAttemptRef.current) return;
    await createAttempt(purchaseAttemptRef.current, receiptEmail.trim());
  }, [createAttempt, receiptEmail]);

  return { creatingPackKey, pendingPurchaseId, message, setMessage, start, check, setPendingPurchaseId, receiptEmail, setReceiptEmail, isReceiptEmailRequired, retryWithReceiptEmail };
}

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { telegramChatRequestIsSameOrigin } from '../lib/telegram-chat-origin.js';
import { codeModeLabAccess, LAB_TOOL_CATALOG } from '../services/code-mode-lab-policy.js';
import { labBudgetStatus, runCodeModeLab, validLabModel, validLabTimeZone, validLabMode, LAB_MODES } from '../services/code-mode-lab.service.js';

export const codeModeLabRouter = Router();
codeModeLabRouter.use(requireAuth, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!codeModeLabAccess(req.user?.id, process.env.CODE_MODE_LAB_ENABLED, process.env.CODE_MODE_LAB_USER_IDS)) {
    res.status(403).json({ error: 'Лаборатория отключена или аккаунт не разрешён.' }); return;
  }
  next();
});
codeModeLabRouter.get('/status', (_req, res) => {
  res.json({ phase: 4, budget: labBudgetStatus(), catalog: LAB_TOOL_CATALOG, codeExecution: true, modes: LAB_MODES,
    configured: Boolean(process.env.CODE_MODE_LAB_OPENAI_API_KEY || process.env.OPENAI_API_KEY) });
});
codeModeLabRouter.post('/run', asyncHandler(async (req, res) => {
  if (!telegramChatRequestIsSameOrigin(req.get('origin'), req.get('host'), req.get('sec-fetch-site'))) {
    res.status(403).json({ error: 'Недопустимый источник запроса' }); return;
  }
  const body = req.body as Record<string, unknown> | null;
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  const model = body?.model, mode = body?.mode, timeZone = body?.timeZone;
  if (!prompt || prompt.length > 12000 || !validLabModel(model) || !validLabMode(mode) || !validLabTimeZone(timeZone)) {
    res.status(400).json({ error: 'Некорректный запрос лаборатории.' }); return;
  }
  const apiKey = process.env.CODE_MODE_LAB_OPENAI_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) { res.status(503).json({ error: 'Ключ API не настроен.' }); return; }
  const budget = labBudgetStatus();
  if (budget.busy || budget.dailyUsedEstimateUsd >= budget.dailyUsd) {
    res.status(429).json({ error: budget.busy ? 'Другой тест ещё выполняется.' : 'Тестовый бюджет исчерпан.' }); return;
  }
  const comparisonId = typeof body?.comparisonId === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(body.comparisonId) ? body.comparisonId : undefined;
  const result = await runCodeModeLab({ userId: req.user!.id, prompt, model, mode, timeZone, apiKey, comparisonId,includeExtras:body?.includeExtras===true,includeWeb:body?.includeWeb===true });
  res.json(result);
}));

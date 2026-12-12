import { personalTaskWriteSettings, personalTaskWriteTarget } from './personal-task-storage-mode.js';

// Independent activation: enabling task storage never silently enables AI writes.
function aiEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { PERSONAL_STORAGE_WRITE_MODE: env.PERSONAL_AI_STORAGE_WRITE_MODE,
    PERSONAL_STORAGE_CANARY_USER_IDS: env.PERSONAL_AI_STORAGE_CANARY_USER_IDS ?? env.PERSONAL_STORAGE_CANARY_USER_IDS };
}
export function personalAiWriteSettings(env: NodeJS.ProcessEnv = process.env) {
  return personalTaskWriteSettings(aiEnvironment(env));
}
export function personalAiWriteTarget(userId: string, env: NodeJS.ProcessEnv = process.env) {
  return personalTaskWriteTarget(userId, aiEnvironment(env));
}

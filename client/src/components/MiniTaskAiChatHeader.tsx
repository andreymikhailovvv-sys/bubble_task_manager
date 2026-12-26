import type { ReactNode } from 'react';
import { Bot, X } from 'lucide-react';
import type { AiChatModel } from '../lib/types';

type Props = {
  taskId: string;
  taskTitle: string;
  model: AiChatModel;
  modelOptions: ReadonlyArray<{ value: AiChatModel; label: string }>;
  monitoringEnabled: boolean;
  monitoringControl: ReactNode;
  hidden: boolean;
  telegramFullscreen: boolean;
  onSelectModel: (model: AiChatModel) => void;
  onClose: () => void;
};

/** Task chat uses the same navigation hierarchy and picker surfaces as general AI chat. */
export function MiniTaskAiChatHeader({
  taskTitle, monitoringEnabled, monitoringControl,
  hidden, telegramFullscreen, onClose
}: Props) {
  return <>
    <header className={'miniapp-ai-chat-header miniapp-ai-chat-header-task miniapp-ai-context-header miniapp-task-ai-context-header' +
      (telegramFullscreen ? ' miniapp-ai-chat-header-telegram-task' : '') +
      (hidden ? ' miniapp-ai-chat-header-hidden' : '')}>
      <div className="miniapp-ai-context-main-row">
        <span className="miniapp-ai-context-icon-button miniapp-task-ai-context-symbol" aria-hidden="true"><Bot size={21}/></span>
        <div className="miniapp-ai-context-title miniapp-task-ai-context-title" title={taskTitle}>
          <span>{taskTitle}</span>
        </div>
        <button type="button" className="miniapp-ai-context-icon-button"
          aria-label="Закрыть диалог с ИИ и вернуться к задаче" onClick={onClose}><X size={21}/></button>
      </div>
      <div className="miniapp-ai-context-controls miniapp-task-ai-context-controls" style={{gridTemplateColumns:"minmax(0, 1fr)"}}>
        <div className="miniapp-ai-context-control miniapp-task-ai-monitor-control">
          <span className="miniapp-ai-context-control-copy">
            <span className="miniapp-ai-context-control-label">Режим</span>
            <span className="miniapp-ai-context-control-value">{monitoringEnabled ? 'Автомониторинг' : 'По запросу'}</span>
          </span>
          {monitoringControl}
        </div>
      </div>
    </header>
  </>;
}

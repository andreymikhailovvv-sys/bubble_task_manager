import type { Request, Response, NextFunction } from 'express';

export function plannerDataLimitError(error:unknown):{status:number;code:string;error:string}|null {
  const message=error instanceof Error?error.message:'';
  if(message.includes('BTM_TASK_COUNT_LIMIT'))return {status:409,code:'TASK_COUNT_LIMIT',error:'Достигнут лимит в 3 000 задач, подзадач, событий и напоминаний. Удалите ненужные записи, чтобы создать новые.'};
  if(message.includes('BTM_SUBTASK_COUNT_LIMIT'))return {status:409,code:'SUBTASK_COUNT_LIMIT',error:'В одной задаче может быть не более 500 подзадач. Удалите или перенесите ненужные подзадачи.'};
  const match=message.match(/BTM_TEXT_LIMIT:[A-Za-z]+\.[A-Za-z]+:(\d+)/);
  if(match)return {status:413,code:'TEXT_LENGTH_LIMIT',error:'Текст слишком длинный. Максимальная длина этого поля: '+Number(match[1]).toLocaleString('ru-RU')+' символов.'};
  return null;
}
// Reject oversized prompts before provider calls; file uploads are separate.
export function validatePlannerAiText(req:Request,res:Response,next:NextFunction) {
  const body=req.body??{};
  for(const key of ['question','userMessage','prompt']) {
    if(typeof body[key]==='string'&&body[key].length>120_000) {
      res.status(413).json({code:'TEXT_LENGTH_LIMIT',error:'Сообщение слишком длинное. Максимум 120 000 символов.'});return;
    }
  }
  if(Array.isArray(body.history)) {
    let bytes=0;
    for(const entry of body.history) {
      if(typeof entry?.content!=='string')continue;
      bytes+=Buffer.byteLength(entry.content,'utf8');
      if(entry.content.length>250_000||bytes>2_000_000) {
        res.status(413).json({code:'TEXT_LENGTH_LIMIT',error:'Переданная история диалога слишком большая. Начните новый диалог.'});return;
      }
    }
  }
  next();
}

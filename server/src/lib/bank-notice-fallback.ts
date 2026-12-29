// Narrow fallback for a completed card purchase when the model returned no
// money action. Never infer transfers, balances, or account identities from
// ambiguous text. The usual privacy and economic action validators still run.
type BankAccount = {id:string;name:string;currency:string};
type BankNotice = {app:string;text:string;accountId?:string};
const bankNames = [
  /^(?:сбер(?:банк)?(?: онлайн)?|sber(?:bank)?(?: online)?)$/iu,
  /^(?:т[ -]?банк|тинькофф(?: банк)?|t[ -]?bank|tinkoff)$/iu,
  /^(?:втб(?: онлайн)?|vtb(?: online)?)$/iu,
  /^(?:альфа[ -]?банк|альфа[ -]?мобайл|alfa[ -]?bank)$/iu,
  /^(?:газпромбанк|gpb|райффайзенбанк|raiffeisen|совкомбанк|халва|почта банк|россельхозбанк)$/iu
];
const normalize = (s:string) => s.replace(/[‐‑‒–—]/g,'-').replace(/\s+/gu,' ').trim();
const unsafe = /отклон|отмен|не\s+(?:прош[её]л|выполн|оплачен|успеш|состоял|оплата|покупка|списан)|неудач|неуспеш|недостаточно|ошибк|ожида|предстои|запланир|будет|лимит|(?:в|за)\s+месяц|(?:предстоящ|следующ)\p{L}*\s+(?:плат[её]ж|оплат|списан)|(?:оплатите|оплатить|пополните|подтвердите|подтверждени|запрос|сч[её]т\s+на\s+оплат|к\s+оплате|напоминани|подписк\p{L}*\s+истека|скидк|выгод|акци[яию]|предложени)|перевод|сбп|пополнен|зачисл|возврат|кэшб[еэ]к|кешб[еэ]к|снят[ие]|наличн|между\s+своими|авторизаци|холд|заблокир|резервир|код(?:ом|а)?[\s:–-]|парол|одноразов|никому не сообщ|\d(?:[ -]?\d){12,18}/iu;
const balance = /(?:у вас (?:ещ[её]|осталось)|(?:баланс|остаток|доступно|осталось)(?!\p{L}))/iu;
const card = /(?:сч[её]т\s+карты|(?:карта|карте|карты|мир|visa|mastercard)\s*(?:[•*·]{1,4}\s*)?\d{4}(?!\d))/iu;
const payment = /(?<!\p{L})(?:оплата|оплачено|покупка|списание|списано)(?!\p{L})/iu;
const rubles = /(?<![\p{L}\d.,+\-])(\d{1,3}(?: \d{3})+|\d+)(?:[,.](\d{1,2}))?\s*(?:₽|руб(?:ль|ля|лей)?\.?|rub|р\.)(?!\p{L})/giu;
export function bankNoticeFallback(notice:BankNotice,accounts:BankAccount[],guidance:string) {
  // A custom selection instruction may intentionally exclude a real payment.
  if(guidance.trim())return null;
  const bank=bankNames.findIndex(pattern=>pattern.test(normalize(notice.app)));
  if(bank<0)return null;
  const text=normalize(notice.text);
  if(unsafe.test(text)||!card.test(text))return null;
  const cutoff=balance.exec(text);
  if(!cutoff)return null;
  const tail=text.slice(cutoff.index+cutoff[0].length);
  // A real numeric balance and card/account marker must follow the payment.
  if(!/^\s*[:=-]?\s*\d/u.test(tail)||[...tail.matchAll(rubles)].length!==1)return null;
  const head=text.slice(0,cutoff.index);
  const verb=payment.exec(head);
  if(!verb)return null;
  // Exactly one amount before the balance, after the operation keyword.
  const amounts=[...head.matchAll(rubles)];
  if(amounts.length!==1||(amounts[0].index??-1)<verb.index+verb[0].length)return null;
  const match=amounts[0];
  // Refuse malformed grouping, signed values and extra adjacent numerals
  // rather than silently accepting the last part of a larger amount.
  if(/[\d+\-.,]\s*$/u.test(head.slice(0,match.index)) && !/(?<!\p{L})[tт]2\s*$/iu.test(head.slice(0,match.index)))return null;
  const whole=match[1].replace(/ /g,'');
  if(whole.length>13)return null;
  const minor=BigInt(whole)*100n+BigInt((match[2]??'').padEnd(2,'0')||'0');
  if(minor<=0n||minor>999999999999999n)return null;
  const available=accounts.filter(a=>a.currency==='RUB');
  const matched=available.filter(a=>bankNames[bank].test(normalize(a.name)));
  const account=notice.accountId?available.find(a=>a.id===notice.accountId):matched.length===1?matched[0]:undefined;
  if(!account)return null;
  const merchant=head.slice(verb.index+verb[0].length,match.index).replace(/^[\s:–-]+|[\s:–-]+$/g,'');
  // Do not copy card digits, links or arbitrary text into a generated title.
  const mobile=/^(?:t2|т2|tele2|теле2)$/iu.test(merchant);
  // Without a separator, a grouped sum after an unknown merchant may
  // actually start with a digit belonging to the merchant's name.
  if(match[1].includes(' ')&&merchant&&!mobile&&!/[:=]\s*$/u.test(head.slice(0,match.index)))return null;
  return {
    action:{operation:'money',kind:'EXPENSE',title:mobile?'Оплата t2':'Оплата картой',
      amountMinor:minor.toString(),sourceAccountId:account.id,category:mobile?'Мобильная связь':null,note:null},
    // Only an explicit user binding can enable automatic application. A
    // name-matched account produces a pending proposal for manual review.
    allowAutoApply:notice.accountId===account.id
  };
}

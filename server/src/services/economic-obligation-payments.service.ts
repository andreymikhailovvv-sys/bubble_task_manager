import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { EconomicActionError } from './economic-ai-action-validation.service.js';
import { debtOperationKind, debtOperationTitle, type EconomicDebtDirection } from '../lib/economic-debt.js';

export function loanTotalMinor(principal: bigint, annualRateBps: number, termMonths: number): bigint {
  if (!Number.isSafeInteger(annualRateBps) || !Number.isSafeInteger(termMonths) ||
      annualRateBps < 0 || annualRateBps > 100000 || termMonths < 1 || termMonths > 600) return 0n;
  const monthlyRate = annualRateBps / 10000 / 12;
  const amount = Number(principal);
  const monthly = monthlyRate
    ? amount * monthlyRate / (1 - Math.pow(1 + monthlyRate, -termMonths))
    : amount / termMonths;
  const total = BigInt(Math.round(monthly)) * BigInt(termMonths);
  return total > principal ? total : principal;
}

export async function recordEconomicPayment(owner:string,type:'debts'|'loans',obligationId:string,accountId:string,amount:bigint,paymentId:string){
  if(amount<=0n||amount>999999999999999n)throw new EconomicActionError('Некорректная сумма платежа.');
  await prisma.$transaction(async tx=>{
    const existing=await tx.economicOperation.findUnique({where:{id:paymentId}});
    if(existing){if(existing.userId!==owner||existing.sourceAccountId!==accountId||existing.amountMinor!==amount||(type==='debts'?existing.debtId!==obligationId:existing.loanId!==obligationId))throw new EconomicActionError('Идентификатор платежа уже используется.');return;}
    const account=await tx.economicAccount.findFirst({where:{id:accountId,userId:owner}});
    if(!account)throw new EconomicActionError('Счёт не найден',404);
    if(type==='debts'){
      const debt=await tx.economicDebt.findFirst({where:{id:obligationId,userId:owner}});
      if(!debt)throw new EconomicActionError('Долг не найден',404);
      const paid=debt.paidMinor+amount;
      if(debt.isClosed||paid>debt.amountMinor)throw new EconomicActionError('Платёж превышает остаток долга.');
      const direction=debt.direction as EconomicDebtDirection;
      await tx.economicOperation.create({data:{id:paymentId,userId:owner,sourceAccountId:accountId,debtId:debt.id,
        debtPhase:'PAYMENT:'+paymentId,amountMinor:amount,kind:debtOperationKind(direction,'SETTLEMENT'),
        title:debtOperationTitle(direction,'SETTLEMENT',debt.counterparty),category:'Долги'}});
      await tx.economicDebt.update({where:{id:debt.id},data:{paidMinor:paid,isClosed:paid===debt.amountMinor}});
    }else{
      const loan=await tx.economicLoan.findFirst({where:{id:obligationId,userId:owner}});
      if(!loan)throw new EconomicActionError('Кредит не найден',404);
      const total=loanTotalMinor(loan.principalMinor,loan.annualRateBps,loan.termMonths),paid=loan.paidMinor+amount;
      if(loan.isClosed||paid>total)throw new EconomicActionError('Платёж превышает расчётный остаток кредита.');
      await tx.economicOperation.create({data:{id:paymentId,userId:owner,sourceAccountId:accountId,loanId:loan.id,amountMinor:amount,
        kind:'DEBT_REPAID',title:'Погашение кредита: '+loan.name,category:'Кредиты'}});
      await tx.economicLoan.update({where:{id:loan.id},data:{paidMinor:paid,isClosed:paid===total}});
    }
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});

}

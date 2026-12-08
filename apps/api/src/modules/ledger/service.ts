import { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

export type JournalLineInput = {
  accountCode: string;
  fundId?: string | null;
  memberId?: string | null;
  debit?: number;
  credit?: number;
  memo?: string;
};

export async function postJournalEntry(tx: Tx, args: {
  groupId: string;
  entryNo: string;
  date: Date;
  description: string;
  sourceType: string;
  sourceId?: string | null;
  postedById?: string | null;
  contributionId?: string | null;
  lines: JournalLineInput[];
}) {
  if (args.lines.length < 2) throw new Error("Journal entry must have at least 2 lines");

  const group = await tx.group.findUnique({ where: { id: args.groupId }, select: { booksClosedThrough: true } });
  if (group?.booksClosedThrough && args.date <= group.booksClosedThrough) {
    throw new Error(`Books are closed through ${group.booksClosedThrough.toISOString().slice(0, 10)}. Cannot post entries on or before this date.`);
  }

  let totalDebit = 0;
  let totalCredit = 0;
  for (const l of args.lines) {
    const d = Math.round(Number(l.debit || 0));
    const c = Math.round(Number(l.credit || 0));
    if (d < 0 || c < 0) throw new Error("Negative amounts are not allowed");
    if (d > 0 && c > 0) throw new Error("A line cannot be both debit and credit");
    if (d === 0 && c === 0) throw new Error("A line must have a debit or credit amount");
    totalDebit += d;
    totalCredit += c;
  }
  if (totalDebit !== totalCredit) {
    throw new Error(`Journal entry is not balanced (debit=${totalDebit}, credit=${totalCredit})`);
  }

  const codes = [...new Set(args.lines.map(l => l.accountCode))];
  const accounts = await tx.financialAccount.findMany({
    where: { groupId: args.groupId, code: { in: codes } },
  });
  const byCode = new Map(accounts.map(a => [a.code, a]));
  for (const code of codes) {
    if (!byCode.has(code)) throw new Error(`Account ${code} not found for this group`);
  }

  const entry = await tx.journalEntry.create({
    data: {
      groupId: args.groupId,
      contributionId: args.contributionId || null,
      entryNo: args.entryNo,
      date: args.date,
      description: args.description,
      sourceType: args.sourceType,
      sourceId: args.sourceId || null,
      postedById: args.postedById || null,
      status: "POSTED",
      lines: {
        create: args.lines.map(l => ({
          accountId: byCode.get(l.accountCode)!.id,
          fundId: l.fundId || null,
          memberId: l.memberId || null,
          debit: Math.round(Number(l.debit || 0)),
          credit: Math.round(Number(l.credit || 0)),
          memo: l.memo || null,
        })),
      },
    },
    include: { lines: { include: { account: true, fund: true } } },
  });
  return entry;
}

export function creditAccountForFundType(fundType: string): string {
  switch (fundType) {
    case "SAVINGS": return "2000"; // Members Savings Liability
    case "WELFARE": return "2100"; // Welfare Fund Balance
    case "LOANS": return "2200";   // General/Fund balance (simplified MVP)
    default: return "2200";        // General Fund Balance
  }
}

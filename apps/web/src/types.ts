export type User = { id: string; name: string; phone: string; email?: string | null };
export type Membership = { id: string; groupId: string; userId: string; memberNo?: string | null; role?: { id: string; name: string } | null; group?: Group };
export type Group = { id: string; name: string; location?: string | null; currency?: string; registrationType?: string | null; paybill?: string | null; accountPrefix?: string | null; activities?: any[]; funds?: any[]; _count?: { members: number } };
export type Plan = { id: string; name: string; amount: number; frequency: string; dueDay?: string | null; isMandatory: boolean; fund?: { id: string; name: string; type: string } };
export type Obligation = { id: string; periodLabel: string; amountDue: number; amountPaid: number; status: string; plan: Plan; member: { id: string; user: { id: string; name: string; phone: string } } };
export type Contribution = { id: string; amount: number; reference: string; source: string; status: string; occurredAt: string; notes?: string | null; plan: Plan; member: { id: string; user: { name: string; phone: string } }; journalEntry?: { id: string; entryNo: string } | null };

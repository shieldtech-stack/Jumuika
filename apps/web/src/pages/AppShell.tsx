import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { getSyncState, initSync, subscribeSync, syncQueuedMutations } from "../sync";
import { ensurePushSubscription } from "../push";
import type { User, Membership, Contribution, Obligation, Plan } from "../types";

type Props = { user: User; memberships: Membership[]; onLogout: () => void; refreshMe: () => Promise<void> };

function fmtKsh(n: number) { return "KSh " + Number(n || 0).toLocaleString("en-KE"); }

export default function AppShell({ user, memberships, onLogout, refreshMe }: Props) {
  const [groupId, setGroupId] = useState((memberships.find((m:any)=>(m.status||'ACTIVE')==='ACTIVE') || memberships[0])?.groupId || "");
  const [tab, setTab] = useState<"dashboard" | "contributions" | "ledger" | "members" | "reports" | "settings" | "approvals">("dashboard");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sync, setSync] = useState(getSyncState());

  const [dashboard, setDashboard] = useState<any>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [obligations, setObligations] = useState<Obligation[]>([]);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [journal, setJournal] = useState<any[]>([]);
  const [trialBalance, setTrialBalance] = useState<any>(null);
  const [showMineOnly, setShowMineOnly] = useState(false);
  const [collections, setCollections] = useState<any>(null);
  const [arrears, setArrears] = useState<any>(null);
  const [statement, setStatement] = useState<any>(null);
  const [statementMemberId, setStatementMemberId] = useState<string>('');
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [memberHistoryId, setMemberHistoryId] = useState<string | null>(null);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);
  const [funds, setFunds] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);

  // manual contribution form
  const [payMemberId, setPayMemberId] = useState("");
  const [payPlanId, setPayPlanId] = useState("");
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payChannel, setPayChannel] = useState("CASH");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [savingPayment, setSavingPayment] = useState(false);

  // new plan form
  const [planName, setPlanName] = useState("");
  const [planAmount, setPlanAmount] = useState<number>(1000);
  const [planFundId, setPlanFundId] = useState("");
  const [planFreq, setPlanFreq] = useState("MONTHLY");
  const [planDueDay, setPlanDueDay] = useState("5th");
  const [planMandatory, setPlanMandatory] = useState(true);
  const [planAmountType, setPlanAmountType] = useState("FIXED");
  const [planGraceDays, setPlanGraceDays] = useState<number>(0);
  const [planPenalty, setPlanPenalty] = useState<number>(0);
  const [planPurpose, setPlanPurpose] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);

  // add member form
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberPhone, setNewMemberPhone] = useState("");
  const [newMemberRoleId, setNewMemberRoleId] = useState("");
  const [newMemberNo, setNewMemberNo] = useState("");
  const [newMemberNationalId, setNewMemberNationalId] = useState("");
  const [newMemberNextOfKinName, setNewMemberNextOfKinName] = useState("");
  const [newMemberNextOfKinPhone, setNewMemberNextOfKinPhone] = useState("");
  const [newMemberBeneficiaryName, setNewMemberBeneficiaryName] = useState("");
  const [newMemberBeneficiaryPhone, setNewMemberBeneficiaryPhone] = useState("");
  const [newMemberBeneficiaryRelation, setNewMemberBeneficiaryRelation] = useState("");
  const [inviteMode, setInviteMode] = useState(false);
  const [addingMember, setAddingMember] = useState(false);

  // contribution cycle/reminders
  const [cyclePeriod, setCyclePeriod] = useState(() => new Date().toISOString().slice(0,7));
  const [runningCycle, setRunningCycle] = useState(false);
  const [runningReminderScan, setRunningReminderScan] = useState(false);
  const [reminderLogs, setReminderLogs] = useState<any[]>([]);
  const [loadingReminderLogs, setLoadingReminderLogs] = useState(false);

  // create group form
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupLocation, setNewGroupLocation] = useState("");
  const [newGroupRegType, setNewGroupRegType] = useState("");
  const [newGroupPaybill, setNewGroupPaybill] = useState("");
  const [creatingGroup, setCreatingGroup] = useState(false);
  // create fund form
  const [newFundName, setNewFundName] = useState("");
  const [newFundType, setNewFundType] = useState("GENERAL");
  const [creatingFund, setCreatingFund] = useState(false);

  // group settings form
  const [settingsName, setSettingsName] = useState("");
  const [settingsLocation, setSettingsLocation] = useState("");
  const [settingsPaybill, setSettingsPaybill] = useState("");
  const [settingsBooksClosedThrough, setSettingsBooksClosedThrough] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  const activeMemberships = useMemo(() => memberships.filter((m:any) => (m.status || 'ACTIVE') === 'ACTIVE'), [memberships]);
  const invitedMemberships = useMemo(() => memberships.filter((m:any) => m.status === 'INVITED'), [memberships]);
  const activeMembership = useMemo(() => activeMemberships.find((m:any) => m.groupId === groupId) || activeMemberships[0], [activeMemberships, groupId]);
  const roleName = (activeMembership?.role?.name || "Member").toLowerCase();
  const canManage = ["admin","treasurer","chairperson","secretary","accountant"].includes(roleName);

  useEffect(() => { if (!groupId && activeMemberships[0]) setGroupId(activeMemberships[0].groupId); }, [activeMemberships, groupId]);

  async function loadReminderLogs() {
    if (!groupId) return;
    setLoadingReminderLogs(true);
    try {
      const r = await api<any>(`/api/groups/${groupId}/reminder-logs`);
      setReminderLogs(r.logs || []);
    } catch {
      // non-fatal
    } finally {
      setLoadingReminderLogs(false);
    }
  }

  async function loadAll() {
    if (!groupId) return;
    setLoading(true); setError(null);
    try {
      const stmtPath = statementMemberId
        ? `/api/groups/${groupId}/reports/member-statement?memberId=${encodeURIComponent(statementMemberId)}`
        : `/api/groups/${groupId}/reports/member-statement`;
      const [d, p, o, c, m, j, f, r, col, ar, st, al, ap] = await Promise.all([
        api<any>(`/api/groups/${groupId}/dashboard`),
        api<any>(`/api/groups/${groupId}/contribution-plans`),
        api<any>(`/api/groups/${groupId}/obligations`),
        api<any>(`/api/groups/${groupId}/contributions`),
        api<any>(`/api/groups/${groupId}/members`),
        api<any>(`/api/groups/${groupId}/journal-entries`),
        api<any>(`/api/groups/${groupId}/funds`),
        api<any>(`/api/groups/${groupId}/roles`),
        api<any>(`/api/groups/${groupId}/reports/collections`),
        api<any>(`/api/groups/${groupId}/reports/arrears`),
        api<any>(stmtPath),
        api<any>(`/api/groups/${groupId}/audit-logs`),
        api<any>(`/api/groups/${groupId}/approvals`).catch(() => ({ approvals: [] })),
      ]);
      setDashboard(d);
      setPlans(p.plans || []);
      setObligations(o.obligations || []);
      setContributions(c.contributions || []);
      setMembers(m.members || []);
      setJournal(j.entries || []);
      setFunds(f.funds || []);
      setRoles(r.roles || []);
      setCollections(col || null);
      setArrears(ar || null);
      setStatement(st || null);
      setAuditLogs(al.logs || []);
      setApprovals(ap.approvals || []);
      const firstActivePlan = (p.plans || []).find((x:any)=>x.isActive);
      if (!payPlanId && firstActivePlan) { setPayPlanId(firstActivePlan.id); setPayAmount(firstActivePlan.amount); }
      const firstActiveMember = (m.members || []).find((x:any)=>x.status==='ACTIVE');
      if (!payMemberId && firstActiveMember) setPayMemberId(firstActiveMember.id);
      if (!planFundId && f.funds?.[0]) setPlanFundId(f.funds[0].id);
      if (!newMemberRoleId && r.roles?.length) { const mem = r.roles.find((x:any)=>x.name==='Member'); setNewMemberRoleId(mem?.id || r.roles[0].id); }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadAll(); /* eslint-disable-next-line */ }, [groupId, statementMemberId]);
  useEffect(() => { if (groupId && canManage) loadReminderLogs().catch(() => null); }, [groupId, canManage]);
  useEffect(() => { initSync(); const unsub = subscribeSync(setSync); return () => { unsub(); }; }, []);

  useEffect(() => {
    if (!groupId || tab !== 'ledger') return;
    api<any>(`/api/groups/${groupId}/trial-balance`).then(setTrialBalance).catch(() => {});
  }, [groupId, tab, journal.length]);

  async function submitManualPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!groupId) return;
    const selectedMember = members.find((m:any)=>m.id===payMemberId);
    if (!selectedMember) { setError('Select an active member.'); return; }
    if (selectedMember.status !== 'ACTIVE') { setError('Selected member is not active. Reactivate before recording contributions.'); return; }
    const selectedPlan: any = plans.find((p:any)=>p.id===payPlanId);
    if (selectedPlan && !selectedPlan.isActive) { setError('Selected contribution plan is inactive.'); return; }
    setSavingPayment(true); setError(null); setNotice(null);
    try {
      const res = await api<any>(`/api/groups/${groupId}/contributions/manual`, {
        method: "POST",
        body: JSON.stringify({
          memberId: payMemberId,
          planId: payPlanId,
          amount: Number(payAmount),
          channel: payChannel,
          reference: payRef || undefined,
          notes: payNotes || undefined,
          occurredAt: payDate ? new Date(payDate + "T12:00:00").toISOString() : undefined,
        }),
      });
      setNotice(`Contribution recorded. Receipt ${res.payment.reference}, journal ${res.journal.entryNo}.`);
      setPayRef(""); setPayNotes("");
      await loadAll();
    } catch (e: any) { setError(e.message); } finally { setSavingPayment(false); }
  }

  async function submitPlan(e: React.FormEvent) {
    e.preventDefault();
    if (!groupId) return;
    setSavingPlan(true); setError(null); setNotice(null);
    try {
      await api<any>(`/api/groups/${groupId}/contribution-plans`, {
        method: "POST",
        body: JSON.stringify({ name: planName, purpose: planPurpose || undefined, amount: Number(planAmount), fundId: planFundId, frequency: planFreq, dueDay: planDueDay, isMandatory: planMandatory, amountType: planAmountType, graceDays: Number(planGraceDays||0), penaltyAmount: Number(planPenalty||0) }),
      });
      setNotice("Contribution plan created.");
      setPlanName(""); setPlanPurpose("");
      await loadAll();
    } catch (e: any) { setError(e.message); } finally { setSavingPlan(false); }
  }

  async function togglePlanActive(plan: any) {
    if (!groupId) return;
    setError(null); setNotice(null);
    try {
      const r = await api<any>(`/api/groups/${groupId}/contribution-plans/${plan.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !plan.isActive }) });
      setNotice(r?.queued ? 'Plan change saved offline and will sync when connection returns.' : `Plan ${!plan.isActive ? 'activated' : 'deactivated'}.`);
      if (!r?.queued) await loadAll();
    } catch (e:any) { setError(e.message); }
  }

  async function submitCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    setCreatingGroup(true); setError(null); setNotice(null);
    try {
      const res = await api<any>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ name: newGroupName, location: newGroupLocation || undefined, registrationType: newGroupRegType || undefined, paybill: newGroupPaybill || undefined }),
      });
      setNotice(`Group created: ${res.group?.name || newGroupName}`);
      setNewGroupName(''); setNewGroupLocation(''); setNewGroupRegType(''); setNewGroupPaybill('');
      await refreshMe();
      if (res.group?.id) setGroupId(res.group.id);
      setTab('dashboard');
    } catch (e:any) { setError(e.message); } finally { setCreatingGroup(false); }
  }
  async function submitCreateFund(e: React.FormEvent) {
    e.preventDefault();
    if (!groupId) return;
    setCreatingFund(true); setError(null); setNotice(null);
    try {
      await api<any>(`/api/groups/${groupId}/funds`, { method: 'POST', body: JSON.stringify({ name: newFundName, type: newFundType }) });
      setNotice('Fund created.');
      setNewFundName('');
      await loadAll();
    } catch (e:any) { setError(e.message); } finally { setCreatingFund(false); }
  }

  async function toggleActivity(key: string, isEnabled: boolean) {
    if (!groupId) return;
    setError(null); setNotice(null);
    try {
      await api<any>(`/api/groups/${groupId}/activities/${key}`, { method: 'PATCH', body: JSON.stringify({ isEnabled }) });
      setNotice(`Activity ${key} ${isEnabled ? 'enabled' : 'disabled'}.`);
      await loadAll();
    } catch (e:any) { setError(e.message); }
  }
  async function updateMember(memberId: string, data: any) {
    if (!groupId) return;
    setError(null); setNotice(null);
    try {
      await api<any>(`/api/groups/${groupId}/members/${memberId}`, { method: 'PATCH', body: JSON.stringify(data) });
      setNotice('Member updated.');
      await loadAll();
    } catch (e:any) { setError(e.message); }
  }

  async function editMemberProfile(member: any) {
    const memberNo = window.prompt('Member number:', member.memberNo || '');
    if (memberNo === null) return;
    const nationalId = window.prompt('National ID (optional):', member.nationalId || '');
    if (nationalId === null) return;
    const nextOfKinName = window.prompt('Next of kin name (optional):', member.nextOfKinName || '');
    if (nextOfKinName === null) return;
    const nextOfKinPhone = window.prompt('Next of kin phone (optional):', member.nextOfKinPhone || '');
    if (nextOfKinPhone === null) return;
    const beneficiaryName = window.prompt('Beneficiary name (optional):', member.beneficiaryName || '');
    if (beneficiaryName === null) return;
    const beneficiaryPhone = window.prompt('Beneficiary phone (optional):', member.beneficiaryPhone || '');
    if (beneficiaryPhone === null) return;
    const beneficiaryRelation = window.prompt('Beneficiary relation (optional):', member.beneficiaryRelation || '');
    if (beneficiaryRelation === null) return;
    await updateMember(member.id, {
      memberNo: memberNo.trim() || undefined,
      nationalId: nationalId.trim() || null,
      nextOfKinName: nextOfKinName.trim() || null,
      nextOfKinPhone: nextOfKinPhone.trim() || null,
      beneficiaryName: beneficiaryName.trim() || null,
      beneficiaryPhone: beneficiaryPhone.trim() || null,
      beneficiaryRelation: beneficiaryRelation.trim() || null,
    });
  }

  async function recordExitSettlement(member: any) {
    if (!groupId) return;
    const amountStr = window.prompt(`Exit settlement amount for ${member.user?.name || 'member'} (KES, 0 allowed):`, String(member.exitSettlementAmount ?? 0));
    if (amountStr === null) return;
    const amount = Number(amountStr);
    if (!Number.isFinite(amount) || amount < 0) { setError('Invalid settlement amount.'); return; }
    const note = window.prompt('Settlement note (optional):', '') ?? '';
    if (!window.confirm(`Record exit settlement of ${fmtKsh(amount)} for ${member.user?.name || 'member'}?`)) return;
    try {
      await api<any>(`/api/groups/${groupId}/members/${member.id}/exit-settlement`, { method:'POST', body: JSON.stringify({ amount: Math.round(amount), note: note || undefined }) });
      setNotice('Exit settlement recorded.');
      await loadAll();
    } catch (e:any) { setError(e.message); }
  }

  async function changeMemberStatus(member: any, nextStatus: 'ACTIVE' | 'SUSPENDED' | 'EXITED') {
    if (!groupId) return;
    const name = member.user?.name || 'this member';
    const actionLabel = nextStatus === 'SUSPENDED' ? 'Suspend' : nextStatus === 'EXITED' ? 'Exit' : 'Reactivate';
    const reason = window.prompt(`${actionLabel} ${name}: enter reason (required, will be submitted for approval):`, member.statusReason || '');
    if (reason === null) return;
    if (reason.trim().length < 3) { setError('A reason (min 3 characters) is required.'); return; }
    const confirmMsg = nextStatus === 'SUSPENDED'
      ? `Submit SUSPEND request for ${name}? A different manager must approve it. Reason: ${reason.trim()}`
      : nextStatus === 'EXITED'
      ? `Submit EXIT request for ${name}? A different manager must approve it. Reason: ${reason.trim()}`
      : `Submit REACTIVATE request for ${name}? A different manager must approve it. Reason: ${reason.trim()}`;
    if (!window.confirm(confirmMsg)) return;
    if (nextStatus !== 'ACTIVE') {
      const confirmWord = nextStatus === 'SUSPENDED' ? 'SUSPEND' : 'EXIT';
      const typed = window.prompt(`Type ${confirmWord} to confirm submitting this approval request for ${name}:`);
      if (typed !== confirmWord) { setError('Confirmation text did not match. Action cancelled.'); return; }
    }
    try {
      await api<any>(`/api/groups/${groupId}/approvals`, { method: 'POST', body: JSON.stringify({ actionType: 'MEMBER_STATUS_CHANGE', entityId: member.id, reason: reason.trim(), payload: { status: nextStatus, memberName: name } }) });
      setNotice(`${actionLabel} request submitted for approval.`);
      await loadAll();
    } catch (e: any) { setError(e.message); }
  }
  async function requestBooksClose() {
    if (!groupId || !settingsBooksClosedThrough) return;
    const reason = window.prompt('Reason for closing books (required):', 'Month-end close');
    if (reason === null) return;
    if (reason.trim().length < 3) { setError('A reason (min 3 characters) is required.'); return; }
    if (!window.confirm(`Submit request to CLOSE books through ${settingsBooksClosedThrough}? A different manager must approve.`)) return;
    try {
      await api<any>(`/api/groups/${groupId}/approvals`, { method:'POST', body: JSON.stringify({ actionType:'BOOKS_CLOSE', entityId: groupId, reason: reason.trim(), payload:{ booksClosedThrough: settingsBooksClosedThrough } }) });
      setNotice('Books-close request submitted for approval.');
      await loadAll();
    } catch(e:any){ setError(e.message); }
  }
  async function requestBooksReopen() {
    if (!groupId) return;
    const reason = window.prompt('Reason for reopening books (required):', 'Correction needed');
    if (reason === null) return;
    if (reason.trim().length < 3) { setError('A reason (min 3 characters) is required.'); return; }
    if (!window.confirm('Submit request to REOPEN books? A different manager must approve.')) return;
    try {
      await api<any>(`/api/groups/${groupId}/approvals`, { method:'POST', body: JSON.stringify({ actionType:'BOOKS_REOPEN', entityId: groupId, reason: reason.trim(), payload:{} }) });
      setNotice('Books-reopen request submitted for approval.');
      await loadAll();
    } catch(e:any){ setError(e.message); }
  }

  async function saveGroupSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!groupId) return;
    setSavingSettings(true); setError(null); setNotice(null);
    try {
      await api<any>(`/api/groups/${groupId}`, { method: 'PATCH', body: JSON.stringify({ name: settingsName || undefined, location: settingsLocation || undefined, paybill: settingsPaybill || undefined }) });
      setNotice('Group settings saved.');
      await loadAll(); await refreshMe();
    } catch (e:any) { setError(e.message); } finally { setSavingSettings(false); }
  }
  async function loadMemberStatement(memberId?: string) {
    if (!groupId) return;
    try {
      const id = memberId ?? statementMemberId;
      const path = id
        ? `/api/groups/${groupId}/reports/member-statement?memberId=${encodeURIComponent(id)}`
        : `/api/groups/${groupId}/reports/member-statement`;
      const st = await api<any>(path);
      setStatement(st || null);
    } catch (e: any) { setError(e.message); }
  }

  function exportTrialBalanceCsv() {
    if (!groupId) return;
    const token = localStorage.getItem('jumuika_token');
    fetch(`/api/groups/${groupId}/trial-balance/export`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (r) => {
        if (!r.ok) throw new Error('Export failed');
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `trial-balance-${groupId}.csv`;
        document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      })
      .catch((e:any) => setError(e.message || 'Export failed'));
  }

  async function actOnApproval(approvalId: string, action: 'approve' | 'reject' | 'cancel') {
    if (!groupId) return;
    const note = action === 'cancel' ? '' : (window.prompt(`${action === 'approve' ? 'Approval' : 'Rejection'} note (optional):`) ?? '');
    if (action === 'approve' && !window.confirm('Approve and execute this request? This will apply the change.')) return;
    if (action === 'reject' && !window.confirm('Reject this request?')) return;
    if (action === 'cancel' && !window.confirm('Cancel this pending request?')) return;
    setApprovalBusyId(approvalId); setError(null); setNotice(null);
    try {
      await api<any>(`/api/groups/${groupId}/approvals/${approvalId}/${action}`, { method: 'POST', body: JSON.stringify({ note: note || undefined }) });
      setNotice(action === 'approve' ? 'Request approved and executed.' : action === 'reject' ? 'Request rejected.' : 'Request cancelled.');
      await loadAll();
    } catch (e:any) { setError(e.message); } finally { setApprovalBusyId(null); }
  }

  function exportArrearsCsv() {
    if (!groupId) return;
    const token = localStorage.getItem('jumuika_token');
    fetch(`/api/groups/${groupId}/reports/arrears/export`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (r) => {
        if (!r.ok) throw new Error('Export failed');
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `arrears-${dashboard?.period || 'period'}.csv`;
        document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      })
      .catch((e:any) => setError(e.message || 'Export failed'));
  }

  function exportCsv(kind: 'collections' | 'statement') {
    if (!groupId) return;
    const path = kind === 'collections'
      ? `/api/groups/${groupId}/reports/collections/export`
      : (statementMemberId
          ? `/api/groups/${groupId}/reports/member-statement/export?memberId=${encodeURIComponent(statementMemberId)}`
          : `/api/groups/${groupId}/reports/member-statement/export`);
    const token = localStorage.getItem('jumuika_token');
    fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (r) => {
        if (!r.ok) throw new Error('Export failed');
        const blob = await r.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = kind === 'collections'
          ? `collections-${dashboard?.period || 'period'}.csv`
          : `member-statement-${(statement?.member?.memberNo || statement?.member?.user?.name || 'member').toString().replace(/[^a-z0-9-_]+/gi,'_')}.csv`;
        document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      })
      .catch((e:any) => setError(e.message || 'Export failed'));
  }

  async function acceptInvite(invite: any) {
    setError(null); setNotice(null);
    try {
      await api<any>(`/api/groups/${invite.groupId}/invites/accept`, { method:'POST' });
      setNotice(`You joined ${invite.group?.name || 'the group'}.`);
      await refreshMe();
      setGroupId(invite.groupId);
    } catch(e:any){ setError(e.message); }
  }

  async function submitMember(e: React.FormEvent) {
    e.preventDefault();
    if (!groupId) return;
    setAddingMember(true); setError(null); setNotice(null);
    try {
      const res = await api<any>(`/api/groups/${groupId}/members`, {
        method: "POST",
        body: JSON.stringify({ name: newMemberName, phone: newMemberPhone, roleId: newMemberRoleId || undefined }),
      });
      setNotice(res.tempPassword ? `Member added. Temporary password (dev only): ${res.tempPassword}` : "Member added.");
      setNewMemberName(""); setNewMemberPhone("");
      await loadAll();
      await refreshMe();
    } catch (e: any) { setError(e.message); } finally { setAddingMember(false); }
  }

  async function requestJournalReversal(entryId: string, entryNo: string) {
    if (!groupId) return;
    const reason = window.prompt(`Reason for reversing journal entry ${entryNo} (required):`);
    if (reason === null) return;
    if (reason.trim().length < 3) { setError('A reason (min 3 characters) is required.'); return; }
    if (!window.confirm('Submit this journal reversal for maker-checker approval? A different manager must approve it before posting.')) return;
    setError(null); setNotice(null);
    try {
      const res = await api<any>(`/api/groups/${groupId}/journal-entries/${entryId}/reverse`, { method:'POST', body: JSON.stringify({ reason: reason.trim() }) });
      setNotice(res?.message || 'Journal reversal submitted for approval.');
      await loadAll();
    } catch (e:any) { setError(e.message); }
  }

  async function reverseContribution(contributionId: string) {
    if (!groupId) return;
    const reason = window.prompt('Reason for reversal (required):');
    if (!reason || reason.trim().length < 3) { if (reason !== null) setError('A reason (min 3 characters) is required.'); return; }
    if (!window.confirm('Submit this reversal for maker-checker approval? A different manager must approve it before it is posted.')) return;
    setError(null); setNotice(null);
    try {
      const res = await api<any>(`/api/groups/${groupId}/contributions/${contributionId}/reverse`, { method: 'POST', body: JSON.stringify({ reason: reason.trim() }) });
      setNotice(res?.message || 'Reversal submitted for approval.');
      await loadAll();
    } catch (e: any) { setError(e.message); }
  }

  async function generateContributionCycle() {
    if (!groupId) return;
    setRunningCycle(true); setError(null); setNotice(null);
    try {
      const r = await api<any>(`/api/groups/${groupId}/contribution-cycles/generate`, { method: 'POST', body: JSON.stringify({ periodLabel: cyclePeriod }) });
      setNotice(`Obligations generated for ${r.periodLabel}. Created: ${r.created}, Active members: ${r.members}, Active plans: ${r.plans}.`);
      await loadAll();
    } catch (e:any) { setError(e.message); } finally { setRunningCycle(false); }
  }

  async function scanContributionReminders(applyPenalties = false) {
    if (!groupId) return;
    if (applyPenalties) {
      const ok = window.confirm('Apply configured plan penalties to overdue obligations for this period? This increases amount due (no ledger posting).');
      if (!ok) return;
    }
    setRunningReminderScan(true); setError(null); setNotice(null);
    try {
      const r = await api<any>(`/api/groups/${groupId}/contribution-reminders/scan`, { method: 'POST', body: JSON.stringify({ periodLabel: cyclePeriod, applyPenalties }) });
      const preview = (r.reminders || []).slice(0,3).map((x:any)=>`${x.memberName}: ${x.planName} (KES ${x.outstanding})`).join(' | ');
      setNotice(`Reminder scan complete for ${r.periodLabel}. Overdue marked: ${r.overdueMarked}, reminders: ${r.remindersMarked}, penalties applied: ${r.penaltiesApplied}.${preview ? ' Preview: ' + preview : ''}`);
      await loadAll();
    } catch (e:any) { setError(e.message); } finally { setRunningReminderScan(false); }
  }

  function prefillPayment(ob: any) {
    setPayMemberId(ob.member?.id || '');
    setPayPlanId(ob.plan?.id || '');
    const due = Math.max(0, (ob.amountDue || 0) - (ob.amountPaid || 0));
    setPayAmount(due > 0 ? due : (ob.plan?.amount || 0));
    setTab('contributions');
    setNotice(`Prefilled payment for ${ob.member?.user?.name || 'member'} - ${ob.plan?.name || 'plan'} (${ob.periodLabel}).`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const summary = dashboard?.summary;
  const group = dashboard?.group;

  useEffect(() => {
    if (group) {
      setSettingsName(group.name || "");
      setSettingsLocation(group.location || "");
      setSettingsPaybill(group.paybill || "");
      setSettingsBooksClosedThrough(group.booksClosedThrough ? String(group.booksClosedThrough).slice(0,10) : "");
    }
  }, [group?.id]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white font-black flex items-center justify-center">J</div>
            <div className="min-w-0">
              <div className="font-bold text-slate-900 leading-tight">Jumuika</div>
              <div className="text-xs text-slate-500 truncate">
                {activeMemberships.length > 0 ? (
                  <select value={groupId} onChange={e=>setGroupId(e.target.value)} className="bg-transparent focus:outline-none text-slate-600 max-w-[260px]">
                    {activeMemberships.map((m:any) => <option key={m.groupId} value={m.groupId}>{m.group?.name || m.groupId}</option>)}
                  </select>
                ) : (invitedMemberships.length>0 ? "Pending invite" : "No group")}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <div className="text-sm font-medium text-slate-800">{user.name}</div>
              <div className="text-xs text-slate-500">{activeMembership?.role?.name || "Member"}</div>
            </div>
            <button onClick={onLogout} className="px-3 py-2 rounded-lg text-sm border border-slate-300 hover:bg-slate-50">Log out</button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-5">
        {(!sync.online || sync.pending > 0 || sync.syncing || sync.lastError) && (
          <div className={`mb-4 rounded-xl border px-4 py-3 text-sm ${!sync.online ? 'border-amber-200 bg-amber-50 text-amber-900' : sync.lastError ? 'border-red-200 bg-red-50 text-red-700' : 'border-blue-200 bg-blue-50 text-blue-900'}`}>
            <div className="flex flex-wrap items-center gap-2 justify-between">
              <div>
                {!sync.online ? 'Offline mode: changes will be queued and synced when connection returns.' : sync.syncing ? 'Syncing queued changes...' : sync.lastError ? `Sync issue: ${sync.lastError}` : 'Queued changes waiting to sync.'}
                {sync.pending > 0 && <span className="ml-2 font-semibold">Pending: {sync.pending}</span>}
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => syncQueuedMutations().catch(()=>null)} className="px-2.5 py-1.5 rounded-lg border border-current/20 hover:bg-white/40">Sync now</button>
              </div>
            </div>
          </div>
        )}
                {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {notice && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

        {invitedMemberships.length > 0 && (
          <div className="mb-4">
            <Card title="Pending group invitations" subtitle="Accept to join the group.">
              <div className="space-y-2">
                {invitedMemberships.map((inv:any) => (
                  <div key={inv.groupId} className="flex items-center justify-between gap-3 border border-amber-200 bg-amber-50 rounded-xl p-3">
                    <div>
                      <div className="font-medium text-slate-900">{inv.group?.name || inv.groupId}</div>
                      <div className="text-xs text-slate-500">Role: {inv.role?.name || 'Member'} ? Status: INVITED</div>
                    </div>
                    <button onClick={()=>acceptInvite(inv)} className="px-3 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800">Accept invite</button>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
        {!groupId ? (
          <div className="max-w-xl">
            <Card title="Create your first group" subtitle="Start a group, configure funds and contribution plans, then add members.">
              <form onSubmit={submitCreateGroup} className="space-y-3">
                <label className="block text-sm"><span className="text-slate-700">Group name</span><input value={newGroupName} onChange={e=>setNewGroupName(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="Upendo Community Group" /></label>
                <label className="block text-sm"><span className="text-slate-700">Location (optional)</span><input value={newGroupLocation} onChange={e=>setNewGroupLocation(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="Kasarani, Nairobi" /></label>
                <label className="block text-sm"><span className="text-slate-700">Registration type (optional)</span><input value={newGroupRegType} onChange={e=>setNewGroupRegType(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="Self-Help Group" /></label>
                <label className="block text-sm"><span className="text-slate-700">PayBill / Till (optional)</span><input value={newGroupPaybill} onChange={e=>setNewGroupPaybill(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="522533" /></label>
                <button disabled={creatingGroup} className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-60">{creatingGroup ? 'Creating...' : 'Create group'}</button>
              </form>
            </Card>
          </div>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap gap-2">
              {[
                ["dashboard","Dashboard"],
                ["contributions","Contributions"],
                ["ledger","Ledger"],
                ["members","Members"],
                ["reports","Reports"],
                ["approvals","Approvals"],
                ["settings","Settings"],
              ].map(([k,label]) => (
                <button key={k} onClick={()=>setTab(k as any)} className={`px-4 py-2 rounded-xl text-sm font-semibold border ${tab===k?"bg-emerald-700 text-white border-emerald-700":"bg-white text-slate-700 border-slate-200 hover:bg-slate-50"}`}>
                  {label}
                  {k==='approvals' && approvals.filter((a:any)=>a.status==='PENDING').length>0 && <span className="ml-2 inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-amber-100 text-amber-900 text-[10px]">{approvals.filter((a:any)=>a.status==='PENDING').length}</span>}
                </button>
              ))}
              <button onClick={async()=>{ try { const r:any = await ensurePushSubscription(groupId); setNotice(r?.subscribed ? 'Push notifications enabled on this device.' : (r?.reason || 'Push not enabled.')); } catch(e:any){ setError(e.message); } }} className="px-4 py-2 rounded-xl text-sm font-medium border border-slate-200 bg-white hover:bg-slate-50">Enable notifications</button>
                            <button onClick={loadAll} className="ml-auto px-4 py-2 rounded-xl text-sm font-medium border border-slate-200 bg-white hover:bg-slate-50">{loading?"Refreshing...":"Refresh"}</button>
            </div>

            {tab === "dashboard" && (
              <div className="space-y-5">
                {canManage && (
                  <Card title="Create another group" subtitle="A user can belong to multiple groups (multi-tenant).">
                    <form onSubmit={submitCreateGroup} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                      <label className="block text-sm"><span className="text-slate-700">Group name</span><input value={newGroupName} onChange={e=>setNewGroupName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="New group name" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Location</span><input value={newGroupLocation} onChange={e=>setNewGroupLocation(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Registration type</span><input value={newGroupRegType} onChange={e=>setNewGroupRegType(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm"><span className="text-slate-700">PayBill/Till</span><input value={newGroupPaybill} onChange={e=>setNewGroupPaybill(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <button disabled={creatingGroup || !newGroupName.trim()} className="px-4 py-2.5 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-60">{creatingGroup?'Creating...':'Create group'}</button>
                    </form>
                  </Card>
                )}
                <div className="bg-gradient-to-r from-emerald-800 to-emerald-600 rounded-2xl p-5 text-white">
                  <div className="text-emerald-100 text-sm">{group?.name || "Group"}{group?.location ? ` â€¢ ${group.location}` : ""}</div>
                  <div className="mt-1 text-2xl font-bold">Group overview</div>
                  <div className="mt-4 grid grid-cols-2 md:grid-cols-5 gap-3">
                    <Stat label="Cash / M-Pesa balance" value={fmtKsh(summary?.cashBalance || 0)} />
                    <Stat label="Collected (period)" value={fmtKsh(summary?.collectedThisPeriod || 0)} />
                    <Stat label="Outstanding (period)" value={fmtKsh(summary?.outstandingThisPeriod || 0)} />
                    <Stat label="Overdue obligations" value={String(summary?.overdueCount ?? 0)} />
                    <Stat label="My contributions (total)" value={fmtKsh(summary?.myContributionsTotal || 0)} />
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-5">
                  <Card title="Fund balances" subtitle="Derived from posted ledger entries">
                    <div className="space-y-3">
                      {(dashboard?.fundBalances || []).map((f:any) => (
                        <div key={f.id} className="flex items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-medium text-slate-800">{f.name}</div>
                            <div className="text-xs text-slate-500">{f.type}</div>
                          </div>
                          <div className="font-semibold text-slate-900">{fmtKsh(f.balance)}</div>
                        </div>
                      ))}
                      {(!dashboard?.fundBalances || dashboard.fundBalances.length===0) && <div className="text-sm text-slate-500">No funds.</div>}
                    </div>
                  </Card>

                  <Card title="My obligations (this period)" subtitle={`Period: ${dashboard?.period || "-"}`}>
                    <div className="space-y-3">
                      {(dashboard?.myObligations || []).map((o:any) => (
                        <div key={o.id} className="flex items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-medium text-slate-800">{o.plan?.name}</div>
                            <div className="text-xs text-slate-500">Due {fmtKsh(o.amountDue)} â€¢ Paid {fmtKsh(o.amountPaid)}</div>
                          </div>
                          <span className={`text-xs px-2 py-1 rounded-full font-semibold ${o.status==="PAID"?"bg-emerald-100 text-emerald-800":o.status==="PARTIAL"?"bg-amber-100 text-amber-800":"bg-slate-100 text-slate-700"}`}>{o.status}</span>
                        </div>
                      ))}
                      {(!dashboard?.myObligations || dashboard.myObligations.length===0) && <div className="text-sm text-slate-500">No obligations found.</div>}
                    </div>
                  </Card>
                </div>

                <Card title="Recent contributions" subtitle="Latest recorded payments (manual or integrated later)">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Member</th><th className="py-2 pr-3">Plan</th><th className="py-2 pr-3">Amount</th><th className="py-2 pr-3">Ref</th><th className="py-2 pr-3">Status</th></tr></thead>
                      <tbody>
                        {(dashboard?.recentContributions || []).map((c:any) => (
                          <tr key={c.id} className="border-b last:border-0">
                            <td className="py-2 pr-3 whitespace-nowrap">{new Date(c.occurredAt).toLocaleDateString()}</td>
                            <td className="py-2 pr-3">{c.member?.user?.name}</td>
                            <td className="py-2 pr-3">{c.plan?.name}</td>
                            <td className="py-2 pr-3 font-medium">{fmtKsh(c.amount)}</td>
                            <td className="py-2 pr-3 text-xs text-slate-500">{c.reference}</td>
                            <td className="py-2 pr-3"><span className={`text-xs px-2 py-1 rounded-full font-semibold ${c.status==='CONFIRMED'?'bg-emerald-100 text-emerald-800':c.status==='REVERSED'?'bg-rose-100 text-rose-800':'bg-slate-100 text-slate-700'}`}>{c.status}</span></td>
                          </tr>
                        ))}
                        {(!dashboard?.recentContributions || dashboard.recentContributions.length===0) && <tr><td className="py-3 text-slate-500" colSpan={6}>No contributions recorded yet.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}

            {tab === "contributions" && (
              <div className="space-y-5">
                <div className="grid lg:grid-cols-2 gap-5">
                  <Card title="Contribution plans" subtitle="Configured rules (blueprint: configurable contribution engine)">
                    <div className="space-y-3">
                                            {plans.map((p:any) => (
                        <div key={p.id} className={`border rounded-xl p-3 flex items-start justify-between gap-3 ${p.isActive ? 'border-slate-200' : 'border-amber-200 bg-amber-50/40'}`}>
                          <div>
                            <div className="font-medium text-slate-900 flex items-center gap-2">{p.name} {!p.isActive && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Inactive</span>}</div>
                            <div className="text-xs text-slate-500 mt-0.5">{p.frequency} • Due {p.dueDay || "-"} • Fund: {p.fund?.name} • {p.isMandatory ? "Mandatory" : "Voluntary"} • {p.amountType}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">Grace {p.graceDays || 0}d • Penalty {fmtKsh(p.penaltyAmount || 0)}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-semibold text-emerald-800">{fmtKsh(p.amount)}</div>
                            {canManage && <button onClick={()=>togglePlanActive(p)} className="mt-2 text-xs px-2 py-1 rounded border border-slate-300 hover:bg-slate-50">{p.isActive ? 'Deactivate' : 'Activate'}</button>}
                          </div>
                        </div>
                      ))}
                      {plans.length===0 && <div className="text-sm text-slate-500">No plans yet.</div>}
                    </div>
                  </Card>

                  <Card title="Record manual contribution" subtitle="Manual recording now. M-Pesa STK push is a future add-on.">
                    {!canManage ? (
                      <div className="text-sm text-slate-600">Only group managers (Admin/Treasurer/Secretary/Accountant) can record manual contributions.</div>
                    ) : (
                      <form onSubmit={submitManualPayment} className="space-y-3">
                        <div className="grid sm:grid-cols-2 gap-3">
                          <label className="block text-sm">
                            <span className="text-slate-700">Member</span>
                            <select value={payMemberId} onChange={e=>setPayMemberId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2">
                              <option value="">Select active member...</option>
                              {members.filter((m:any)=>m.status === 'ACTIVE').map((m:any)=>(<option key={m.id} value={m.id}>{m.user?.name} ({m.memberNo || m.user?.phone})</option>))}
                            </select>
                          </label>
                          <label className="block text-sm">
                            <span className="text-slate-700">Plan</span>
                            <select value={payPlanId} onChange={e=>{setPayPlanId(e.target.value); const p=plans.find((x:any)=>x.id===e.target.value); if(p) setPayAmount(p.amount);}} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2">
                              <option value="">Select active plan...</option>
                              {plans.filter((p:any)=>p.isActive).map((p:any)=>(<option key={p.id} value={p.id}>{p.name}</option>))}
                            </select>
                          </label>
                          <label className="block text-sm">
                            <span className="text-slate-700">Amount (KES)</span>
                            <input type="number" min={1} value={payAmount} onChange={e=>setPayAmount(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
                          </label>
                          <label className="block text-sm">
                            <span className="text-slate-700">Channel</span>
                            <select value={payChannel} onChange={e=>setPayChannel(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2">
                              <option value="CASH">Cash (recorded manually)</option>
                              <option value="MPESA_MANUAL">M-Pesa (manual confirmation)</option>
                              <option value="BANK">Bank transfer (manual)</option>
                              <option value="AIRTEL_MANUAL">Airtel Money (manual)</option>
                            </select>
                          </label>
                          <label className="block text-sm">
                            <span className="text-slate-700">Date received</span>
                            <input type="date" value={payDate} onChange={e=>setPayDate(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
                          </label>
                          <label className="block text-sm">
                            <span className="text-slate-700">Reference (optional)</span>
                            <input value={payRef} onChange={e=>setPayRef(e.target.value)} placeholder="Receipt / M-Pesa code" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
                          </label>
                        </div>
                        <label className="block text-sm">
                          <span className="text-slate-700">Notes (optional)</span>
                          <input value={payNotes} onChange={e=>setPayNotes(e.target.value)} placeholder="e.g. Paid at meeting" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
                        </label>
                        <button disabled={savingPayment || !payMemberId || !payPlanId || payAmount<=0} className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-60">
                          {savingPayment ? "Recording..." : "Record contribution (posts ledger)"}
                        </button>
                        <p className="text-xs text-slate-500">This creates a payment record, contribution record, and a balanced double-entry journal entry.</p>
                      </form>
                    )}
                  </Card>
                </div>

                <Card title="Obligations (current period)" subtitle="What members owe vs paid (plan -> obligation -> contribution -> journal)">
                  {canManage && (
                    <div className="mb-4 flex flex-wrap items-end gap-2 border border-slate-200 rounded-xl p-3 bg-slate-50">
                      <label className="block text-sm">
                        <span className="text-slate-700">Cycle period</span>
                        <input type="month" value={cyclePeriod} onChange={e=>setCyclePeriod(e.target.value)} className="mt-1 rounded-xl border border-slate-300 px-3 py-2 bg-white" />
                      </label>
                      <button onClick={generateContributionCycle} disabled={runningCycle || !cyclePeriod} className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm hover:bg-slate-100 disabled:opacity-60">{runningCycle ? 'Generating...' : 'Generate obligations'}</button>
                      <button onClick={()=>scanContributionReminders(false)} disabled={runningReminderScan || !cyclePeriod} className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-sm hover:bg-amber-100 disabled:opacity-60">{runningReminderScan ? 'Scanning...' : 'Scan reminders / mark overdue'}</button>
                      <button onClick={()=>scanContributionReminders(true)} disabled={runningReminderScan || !cyclePeriod} className="px-3 py-2 rounded-lg border border-rose-300 bg-rose-50 text-rose-900 text-sm hover:bg-rose-100 disabled:opacity-60">{runningReminderScan ? 'Scanning...' : 'Apply penalties + scan'}</button>
                      <div className="text-xs text-slate-500">Penalties are recorded on obligations (no automatic ledger posting in this MVP). Reminders are logged/delivered via configured channel (webhook/log) with cooldown.</div>
                    </div>
                  )}
                  {canManage && (
                    <div className="mb-4 border border-slate-200 rounded-xl p-3">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div>
                          <div className="text-sm font-medium text-slate-800">Reminder delivery log</div>
                          <div className="text-xs text-slate-500">Recent reminder deliveries/log entries for this group.</div>
                        </div>
                        <button onClick={()=>loadReminderLogs().catch((e:any)=>setError(e.message))} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 hover:bg-slate-50">{loadingReminderLogs ? 'Loading...' : 'Refresh logs'}</button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-2">When</th><th className="py-2 pr-2">Member</th><th className="py-2 pr-2">Period</th><th className="py-2 pr-2">Channel</th><th className="py-2 pr-2">Status</th><th className="py-2 pr-2">Message</th></tr></thead>
                          <tbody>
                            {reminderLogs.slice(0,10).map((l:any)=>(
                              <tr key={l.id} className="border-b last:border-0 align-top">
                                <td className="py-2 pr-2 whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</td>
                                <td className="py-2 pr-2">{l.member?.user?.name || '-'}</td>
                                <td className="py-2 pr-2">{l.obligation?.periodLabel || '-'}</td>
                                <td className="py-2 pr-2">{l.channel}</td>
                                <td className="py-2 pr-2"><span className={`px-1.5 py-0.5 rounded ${l.status==='SENT'?'bg-emerald-100 text-emerald-800':l.status==='FAILED'?'bg-red-100 text-red-800':l.status==='SKIPPED'?'bg-amber-100 text-amber-800':'bg-slate-100 text-slate-700'}`}>{l.status}</span></td>
                                <td className="py-2 pr-2 text-slate-600">{l.message}</td>
                              </tr>
                            ))}
                            {reminderLogs.length===0 && <tr><td className="py-3 text-slate-500" colSpan={6}>No reminder logs yet.</td></tr>}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-3">Member</th><th className="py-2 pr-3">Plan</th><th className="py-2 pr-3">Period</th><th className="py-2 pr-3">Due</th><th className="py-2 pr-3">Paid</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Action</th></tr></thead>
                      <tbody>
                        {obligations.map((o:any)=>(
                          <tr key={o.id} className="border-b last:border-0">
                            <td className="py-2 pr-3">{o.member?.user?.name}</td>
                            <td className="py-2 pr-3">{o.plan?.name}</td>
                            <td className="py-2 pr-3">{o.periodLabel}</td>
                            <td className="py-2 pr-3">{fmtKsh(o.amountDue)}</td>
                            <td className="py-2 pr-3">{fmtKsh(o.amountPaid)}</td>
                            <td className="py-2 pr-3"><span className={`text-xs px-2 py-1 rounded-full font-semibold ${o.status==="PAID"?"bg-emerald-100 text-emerald-800":o.status==="PARTIAL"?"bg-amber-100 text-amber-800":"bg-slate-100 text-slate-700"}`}>{o.status}</span></td>
                            <td className="py-2 pr-3">{canManage && o.status !== "PAID" && <button onClick={()=>prefillPayment(o)} className="text-xs px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 font-semibold">Record</button>}</td>
                          </tr>
                        ))}
                        {obligations.length===0 && <tr><td className="py-3 text-slate-500" colSpan={7}>No obligations for this period.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>

                <Card title="Recorded contributions" subtitle="Manual records (M-Pesa STK is a future add-on). Reversals use maker-checker approval before posting.">
                  <div className="mb-3 flex gap-2">
                    <button onClick={()=>setShowMineOnly(false)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${!showMineOnly?'bg-slate-900 text-white border-slate-900':'bg-white text-slate-600 border-slate-200'}`}>All</button>
                    <button onClick={()=>setShowMineOnly(true)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${showMineOnly?'bg-slate-900 text-white border-slate-900':'bg-white text-slate-600 border-slate-200'}`}>My receipts</button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Member</th><th className="py-2 pr-3">Plan</th><th className="py-2 pr-3">Amount</th><th className="py-2 pr-3">Channel</th><th className="py-2 pr-3">Ref</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Action</th></tr></thead>
                      <tbody>
                        {contributions.filter((c:any)=> !showMineOnly || c.member?.user?.id === user.id).map((c:any) => (
                          <tr key={c.id} className="border-b last:border-0">
                            <td className="py-2 pr-3 whitespace-nowrap">{new Date(c.occurredAt).toLocaleDateString()}</td>
                            <td className="py-2 pr-3">{c.member?.user?.name}</td>
                            <td className="py-2 pr-3">{c.plan?.name}</td>
                            <td className="py-2 pr-3 font-medium">{fmtKsh(c.amount)}</td>
                            <td className="py-2 pr-3 text-xs">{c.payment?.channel || c.source}</td>
                            <td className="py-2 pr-3 text-xs text-slate-500">{c.reference}</td>
                            <td className="py-2 pr-3"><span className={`text-xs px-2 py-1 rounded-full font-semibold ${c.status==='CONFIRMED'?'bg-emerald-100 text-emerald-800':c.status==='REVERSED'?'bg-rose-100 text-rose-800':'bg-slate-100 text-slate-700'}`}>{c.status}</span></td>
                            <td className="py-2 pr-3">{canManage && c.status==='CONFIRMED' && <button onClick={()=>reverseContribution(c.id)} className="text-xs px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 font-semibold">Request reversal</button>}</td>
                          </tr>
                        ))}
                        {contributions.length===0 && <tr><td className="py-3 text-slate-500" colSpan={8}>No contributions recorded yet.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>

                {canManage && (
                  <Card title="Create contribution plan" subtitle="Configurable without code changes">
                    <form onSubmit={submitPlan} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <label className="block text-sm"><span className="text-slate-700">Name</span><input value={planName} onChange={e=>setPlanName(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="Monthly Savings" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Purpose (optional)</span><input value={planPurpose} onChange={e=>setPlanPurpose(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="Member savings" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Amount (KES)</span><input type="number" min={1} value={planAmount} onChange={e=>setPlanAmount(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Amount type</span><select value={planAmountType} onChange={e=>setPlanAmountType(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"><option value="FIXED">FIXED</option><option value="VARIABLE">VARIABLE</option></select></label>
                      <label className="block text-sm"><span className="text-slate-700">Fund</span><select value={planFundId} onChange={e=>setPlanFundId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2">{funds.map((f:any)=>(<option key={f.id} value={f.id}>{f.name}</option>))}</select></label>
                      <label className="block text-sm"><span className="text-slate-700">Frequency</span><select value={planFreq} onChange={e=>setPlanFreq(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2">{["DAILY","WEEKLY","MONTHLY","QUARTERLY","ANNUAL","ONE_TIME","EVENT"].map(f=><option key={f} value={f}>{f}</option>)}</select></label>
                      <label className="block text-sm"><span className="text-slate-700">Due day</span><input value={planDueDay} onChange={e=>setPlanDueDay(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="5th" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Grace days</span><input type="number" min={0} value={planGraceDays} onChange={e=>setPlanGraceDays(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Penalty (KES)</span><input type="number" min={0} value={planPenalty} onChange={e=>setPlanPenalty(Number(e.target.value))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm flex items-end gap-2 pb-2"><input type="checkbox" checked={planMandatory} onChange={e=>setPlanMandatory(e.target.checked)} /> <span className="text-slate-700">Mandatory</span></label>
                      <div className="sm:col-span-2 lg:col-span-3"><button disabled={savingPlan} className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-60">{savingPlan?"Saving...":"Create plan"}</button></div>
                    </form>
                  </Card>
                )}
              </div>
            )}

            {tab === "ledger" && (
              <div className="space-y-5">
                <Card title="Trial balance" subtitle="Ledger-derived balances by account (should balance).">
                  <div className="mb-3 flex items-center gap-2 flex-wrap">
                    <button onClick={exportTrialBalanceCsv} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50">Export CSV</button>
                    <span className={`text-xs px-2 py-1 rounded-full font-semibold ${trialBalance?.balanced ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {trialBalance?.balanced ? 'Balanced' : 'Not balanced'}
                    </span>
                    <span className="text-xs text-slate-500">Debits: {fmtKsh(trialBalance?.totals?.debit || 0)} | Credits: {fmtKsh(trialBalance?.totals?.credit || 0)}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-3">Code</th><th className="py-2 pr-3">Account</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Fund</th><th className="py-2 pr-3">Debit</th><th className="py-2 pr-3">Credit</th><th className="py-2 pr-3">Balance</th></tr></thead>
                      <tbody>
                        {(trialBalance?.rows || []).map((r:any) => (
                          <tr key={r.accountId} className="border-b last:border-0">
                            <td className="py-2 pr-3 font-mono text-xs">{r.code}</td>
                            <td className="py-2 pr-3">{r.name}</td>
                            <td className="py-2 pr-3 text-xs text-slate-500">{r.type}</td>
                            <td className="py-2 pr-3 text-xs text-slate-500">{r.fund || '-'}</td>
                            <td className="py-2 pr-3">{r.debit ? fmtKsh(r.debit) : '-'}</td>
                            <td className="py-2 pr-3">{r.credit ? fmtKsh(r.credit) : '-'}</td>
                            <td className="py-2 pr-3 font-medium">{fmtKsh(r.balance)}</td>
                          </tr>
                        ))}
                        {(!trialBalance?.rows || trialBalance.rows.length===0) && <tr><td className="py-3 text-slate-500" colSpan={7}>No ledger accounts.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>

                <Card title="Journal entries (double-entry)" subtitle="Every confirmed contribution posts a balanced debit/credit entry. Immutable history (reversals, not deletes).">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Entry</th><th className="py-2 pr-3">Description</th><th className="py-2 pr-3">Debit</th><th className="py-2 pr-3">Credit</th><th className="py-2 pr-3">Amount</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Action</th></tr></thead>
                      <tbody>
                        {journal.map((e:any) => {
                          const debit = e.lines?.find((l:any)=>l.debit>0);
                          const credit = e.lines?.find((l:any)=>l.credit>0);
                          return (
                            <tr key={e.id} className="border-b last:border-0 align-top">
                              <td className="py-2 pr-3 whitespace-nowrap">{new Date(e.date).toLocaleDateString()}</td>
                              <td className="py-2 pr-3 font-medium text-slate-800">{e.entryNo}</td>
                              <td className="py-2 pr-3">
                                <div>{e.description}</div>
                                <div className="text-xs text-slate-500">Source: {e.sourceType}{e.contribution?.reference ? ` ? ${e.contribution.reference}` : ""}</div>
                              </td>
                              <td className="py-2 pr-3 text-xs">{debit?.account?.code} {debit?.account?.name}</td>
                              <td className="py-2 pr-3 text-xs">{credit?.account?.code} {credit?.account?.name}</td>
                              <td className="py-2 pr-3 font-semibold">{fmtKsh(debit?.debit || credit?.credit || 0)}</td>
                              <td className="py-2 pr-3"><span className={`text-xs px-2 py-1 rounded-full font-semibold ${e.status==='POSTED'?'bg-emerald-100 text-emerald-800':e.status==='REVERSED'?'bg-rose-100 text-rose-800':'bg-slate-100 text-slate-700'}`}>{e.status}</span></td>
                              <td className="py-2 pr-3">{canManage && e.status==='POSTED' && !e.reversalOfId && <button onClick={()=>requestJournalReversal(e.id, e.entryNo)} className="text-xs px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 font-semibold">Request reversal</button>}</td>
                            </tr>
                          );
                        })}
                        {journal.length===0 && <tr><td className="py-3 text-slate-500" colSpan={8}>No journal entries yet.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}


            {tab === "approvals" && (
              <div className="space-y-5">
                <Card title="Maker-checker approvals" subtitle="Sensitive actions require a second manager. Requester cannot approve their own request.">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-3">When</th><th className="py-2 pr-3">Action</th><th className="py-2 pr-3">Reason</th><th className="py-2 pr-3">Requested by</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Review</th></tr></thead>
                      <tbody>
                        {approvals.map((a:any) => {
                          const payload = a.payload || {};
                          const label = a.actionType === 'CONTRIBUTION_REVERSAL' ? `Reverse contribution ${payload.reference || a.entityId || ''}`
                            : a.actionType === 'MEMBER_STATUS_CHANGE' ? `Member status: ${payload.memberName || a.entityId || ''} -> ${payload.status || ''}`
                            : a.actionType === 'MEMBER_ROLE_CHANGE' ? `Member role: ${payload.memberName || a.entityId || ''} -> ${payload.roleName || 'No role'}`
                            : a.actionType === 'BOOKS_CLOSE' ? `Close books through ${payload.booksClosedThrough || ''}`
                            : a.actionType === 'BOOKS_REOPEN' ? 'Reopen books'
                            : a.actionType === 'JOURNAL_REVERSAL' ? `Reverse journal entry ${payload.entryNo || a.entityId || ''}`
                            : a.actionType;
                          const canAct = a.status === 'PENDING' && a.requestedBy?.id !== user.id;
                          const isMine = a.requestedBy?.id === user.id;
                          return (
                            <tr key={a.id} className="border-b last:border-0 align-top">
                              <td className="py-2 pr-3 whitespace-nowrap text-xs text-slate-500">{new Date(a.createdAt).toLocaleString()}</td>
                              <td className="py-2 pr-3"><div className="font-medium text-slate-900">{label}</div><div className="text-[11px] text-slate-400">{a.actionType}</div></td>
                              <td className="py-2 pr-3 text-xs text-slate-600 max-w-[260px]">{a.reason}{a.reviewNote ? <div className="text-slate-400 mt-1">Review note: {a.reviewNote}</div> : null}</td>
                              <td className="py-2 pr-3 text-xs">{a.requestedBy?.name || '-'}</td>
                              <td className="py-2 pr-3"><span className={`text-xs px-2 py-1 rounded-full font-semibold ${a.status==='PENDING'?'bg-amber-100 text-amber-800':a.status==='EXECUTED'||a.status==='APPROVED'?'bg-emerald-100 text-emerald-800':a.status==='REJECTED'||a.status==='FAILED'?'bg-rose-100 text-rose-800':'bg-slate-100 text-slate-700'}`}>{a.status}</span></td>
                              <td className="py-2 pr-3">
                                {a.status === 'PENDING' && (
                                  <div className="flex gap-1 flex-wrap">
                                    {canAct && <button disabled={approvalBusyId===a.id} onClick={()=>actOnApproval(a.id,'approve')} className="text-xs px-2 py-1 rounded border border-emerald-200 text-emerald-800 disabled:opacity-50">Approve</button>}
                                    {canAct && <button disabled={approvalBusyId===a.id} onClick={()=>actOnApproval(a.id,'reject')} className="text-xs px-2 py-1 rounded border border-rose-200 text-rose-800 disabled:opacity-50">Reject</button>}
                                    {isMine && <button disabled={approvalBusyId===a.id} onClick={()=>actOnApproval(a.id,'cancel')} className="text-xs px-2 py-1 rounded border border-slate-300 text-slate-700 disabled:opacity-50">Cancel</button>}
                                    {!canAct && !isMine && <span className="text-xs text-slate-400">No action</span>}
                                    {isMine && !canAct && <span className="text-[11px] text-slate-400">Awaiting another manager</span>}
                                  </div>
                                )}
                                {a.reviewedBy?.name && <div className="text-[11px] text-slate-400 mt-1">By {a.reviewedBy.name}</div>}
                              </td>
                            </tr>
                          );
                        })}
                        {approvals.length===0 && <tr><td className="py-3 text-slate-500" colSpan={6}>No approval requests yet.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}
            {tab === "settings" && (
              <div className="space-y-5">
                <Card title="Group settings" subtitle="Configure the group profile used across receipts and reports.">
                  <form onSubmit={saveGroupSettings} className="grid sm:grid-cols-2 gap-3">
                    <label className="block text-sm"><span className="text-slate-700">Group name</span><input value={settingsName} onChange={e=>setSettingsName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                    <label className="block text-sm"><span className="text-slate-700">Location</span><input value={settingsLocation} onChange={e=>setSettingsLocation(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                    <label className="block text-sm"><span className="text-slate-700">PayBill / Till / account ref</span><input value={settingsPaybill} onChange={e=>setSettingsPaybill(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                    <div className="flex items-end"><button disabled={savingSettings || !canManage} className="px-4 py-2.5 rounded-xl bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-60">{savingSettings?'Saving...':'Save settings'}</button></div>
                  </form>
                  {!canManage && <p className="text-xs text-slate-500 mt-2">Only managers can change settings.</p>}
                </Card>

                <Card title="Books close (period control)" subtitle="Closing books blocks new postings/reversals on or before the closed-through date. Close/reopen requires maker-checker approval.">
                  <div className="grid sm:grid-cols-2 gap-3 items-end">
                    <label className="block text-sm">
                      <span className="text-slate-700">Close books through date</span>
                      <input type="date" value={settingsBooksClosedThrough} onChange={e=>setSettingsBooksClosedThrough(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
                      <div className="text-[11px] text-slate-500 mt-1">Example: set 2026-12-31 to lock December and earlier.</div>
                    </label>
                    <div className="flex gap-2 flex-wrap">
                      <button disabled={!canManage || !settingsBooksClosedThrough} onClick={requestBooksClose} className="px-4 py-2.5 rounded-xl bg-amber-600 text-white font-semibold hover:bg-amber-700 disabled:opacity-60">Request close</button>
                      <button disabled={!canManage || !group?.booksClosedThrough} onClick={requestBooksReopen} className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold hover:bg-slate-50 disabled:opacity-60">Request reopen</button>
                    </div>
                  </div>
                  <div className="mt-3 text-sm">
                    {group?.booksClosedThrough
                      ? <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">Books closed through <b>{String(group.booksClosedThrough).slice(0,10)}</b></span>
                      : <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">Books are open (no close date)</span>}
                  </div>
                </Card>

                <Card title="Activity modules" subtitle="Enable the activities this group uses (configurable platform).">
                  <div className="space-y-2">
                    {(group?.activities || []).map((a:any) => (
                      <div key={a.id} className="flex items-center justify-between gap-3 border border-slate-200 rounded-xl p-3">
                        <div>
                          <div className="font-medium text-slate-800">{a.name}</div>
                          <div className="text-xs text-slate-500">{a.key}</div>
                        </div>
                        <button disabled={!canManage} onClick={()=>toggleActivity(a.key, !a.isEnabled)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${a.isEnabled?'bg-emerald-100 text-emerald-800 border-emerald-200':'bg-slate-100 text-slate-600 border-slate-200'} disabled:opacity-60`}>{a.isEnabled ? 'Enabled' : 'Disabled'}</button>
                      </div>
                    ))}
                    {(!group?.activities || group.activities.length===0) && <div className="text-sm text-slate-500">No activities.</div>}
                  </div>
                </Card>

                <Card title="Funds" subtitle="Funds separate money purposes (savings, welfare, development, etc.).">
                  <div className="space-y-2 mb-4">
                    {(dashboard?.fundBalances || funds || []).map((f:any) => (
                      <div key={f.id} className="flex items-center justify-between gap-3 border border-slate-200 rounded-xl p-3">
                        <div><div className="font-medium text-slate-800">{f.name}</div><div className="text-xs text-slate-500">{f.type}</div></div>
                        <div className="font-semibold">{fmtKsh(f.balance || 0)}</div>
                      </div>
                    ))}
                  </div>
                  {canManage && (
                    <form onSubmit={submitCreateFund} className="grid sm:grid-cols-3 gap-3 items-end border-t border-slate-100 pt-4">
                      <label className="block text-sm"><span className="text-slate-700">Fund name</span><input value={newFundName} onChange={e=>setNewFundName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="Education Fund" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Type</span>
                        <select value={newFundType} onChange={e=>setNewFundType(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2">
                          {['GENERAL','SAVINGS','WELFARE','LOANS','DEVELOPMENT'].map(t=><option key={t} value={t}>{t}</option>)}
                        </select>
                      </label>
                      <button disabled={creatingFund || !newFundName.trim()} className="px-4 py-2.5 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-60">{creatingFund?'Creating...':'Add fund'}</button>
                    </form>
                  )}
                </Card>
              </div>
            )}

            {tab === "reports" && (
              <div className="space-y-5">
                <Card title="Collections summary (period)" subtitle={`Period: ${collections?.period || dashboard?.period || '-'}`}>
                  <div className="mb-3 flex gap-2">
                    <button onClick={()=>exportCsv('collections')} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50">Export CSV</button>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3 mb-4">
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3"><div className="text-xs text-slate-500">Expected</div><div className="font-bold text-lg">{fmtKsh(collections?.totals?.due || 0)}</div></div>
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3"><div className="text-xs text-emerald-700">Collected</div><div className="font-bold text-lg text-emerald-800">{fmtKsh(collections?.totals?.paid || 0)}</div></div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3"><div className="text-xs text-amber-700">Outstanding</div><div className="font-bold text-lg text-amber-800">{fmtKsh(collections?.totals?.outstanding || 0)}</div></div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-3">Plan</th><th className="py-2 pr-3">Fund</th><th className="py-2 pr-3">Due</th><th className="py-2 pr-3">Paid</th><th className="py-2 pr-3">Outstanding</th><th className="py-2 pr-3">Completion</th></tr></thead>
                      <tbody>
                        {(collections?.byPlan || []).map((r:any)=> (
                          <tr key={r.planId} className="border-b last:border-0"><td className="py-2 pr-3 font-medium">{r.planName}</td><td className="py-2 pr-3">{r.fundName || '-'}</td><td className="py-2 pr-3">{fmtKsh(r.due)}</td><td className="py-2 pr-3">{fmtKsh(r.paid)}</td><td className="py-2 pr-3">{fmtKsh(r.outstanding)}</td><td className="py-2 pr-3">{r.paidCount}/{r.count}</td></tr>
                        ))}
                        {(!collections?.byPlan || collections.byPlan.length===0) && <tr><td className="py-3 text-slate-500" colSpan={6}>No collection data.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>



                <Card title="Arrears (period)" subtitle={`Members with outstanding obligations for ${arrears?.period || dashboard?.period || '-'}`}>
                  <div className="mb-3 flex gap-2 items-center">
                    <button onClick={exportArrearsCsv} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50">Export CSV</button>
                    <span className="text-xs text-slate-500">{arrears?.totals?.members || 0} member(s) ? Outstanding {fmtKsh(arrears?.totals?.outstanding || 0)}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-3">Member</th><th className="py-2 pr-3">Phone</th><th className="py-2 pr-3">Due</th><th className="py-2 pr-3">Paid</th><th className="py-2 pr-3">Outstanding</th><th className="py-2 pr-3">Items</th></tr></thead>
                      <tbody>
                        {(arrears?.rows || []).map((r:any)=> (
                          <tr key={r.memberId} className="border-b last:border-0">
                            <td className="py-2 pr-3">{r.memberName}{r.memberNo ? <span className="text-xs text-slate-400"> ({r.memberNo})</span> : null}</td>
                            <td className="py-2 pr-3 text-xs text-slate-500">{r.phone || '-'}</td>
                            <td className="py-2 pr-3">{fmtKsh(r.due)}</td>
                            <td className="py-2 pr-3">{fmtKsh(r.paid)}</td>
                            <td className="py-2 pr-3 font-medium text-amber-800">{fmtKsh(r.outstanding)}</td>
                            <td className="py-2 pr-3">{r.overdueCount}/{r.obligationCount}</td>
                          </tr>
                        ))}
                        {(!arrears?.rows || arrears.rows.length===0) && <tr><td className="py-3 text-slate-500" colSpan={6}>No arrears for this period.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>
                <Card title="Member statement" subtitle={statement?.member ? `${statement.member.user?.name} (${statement.member.memberNo || 'No member no'})` : 'Statement'}>
                  <div className="mb-3 flex flex-wrap gap-2 items-center">
                    {canManage && (
                      <select
                        value={statementMemberId}
                        onChange={async (e)=>{ const v=e.target.value; setStatementMemberId(v); await loadMemberStatement(v); }}
                        className="px-3 py-1.5 rounded-lg text-xs border border-slate-300 bg-white"
                      >
                        <option value="">My statement</option>
                        {members.map((m:any)=>(<option key={m.id} value={m.id}>{m.user?.name} ({m.memberNo || m.user?.phone})</option>))}
                      </select>
                    )}
                    <button onClick={()=>exportCsv('statement')} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50">Export CSV</button>
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3 mb-4">
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3"><div className="text-xs text-slate-500">Total due</div><div className="font-bold">{fmtKsh(statement?.totals?.totalDue || 0)}</div></div>
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3"><div className="text-xs text-emerald-700">Total paid</div><div className="font-bold text-emerald-800">{fmtKsh(statement?.totals?.totalPaid || 0)}</div></div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3"><div className="text-xs text-amber-700">Outstanding</div><div className="font-bold text-amber-800">{fmtKsh(statement?.totals?.totalOutstanding || 0)}</div></div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Plan</th><th className="py-2 pr-3">Amount</th><th className="py-2 pr-3">Ref</th><th className="py-2 pr-3">Status</th></tr></thead>
                      <tbody>
                        {(statement?.contributions || []).slice(0,20).map((c:any)=>(
                          <tr key={c.id} className="border-b last:border-0"><td className="py-2 pr-3 whitespace-nowrap">{new Date(c.occurredAt).toLocaleDateString()}</td><td className="py-2 pr-3">{c.plan?.name}</td><td className="py-2 pr-3">{fmtKsh(c.amount)}</td><td className="py-2 pr-3 text-xs text-slate-500">{c.reference}</td><td className="py-2 pr-3"><span className={`text-xs px-2 py-1 rounded-full font-semibold ${c.status==='CONFIRMED'?'bg-emerald-100 text-emerald-800':'bg-rose-100 text-rose-800'}`}>{c.status}</span></td></tr>
                        ))}
                        {(!statement?.contributions || statement.contributions.length===0) && <tr><td className="py-3 text-slate-500" colSpan={5}>No statement entries.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>

                <Card title="Audit log" subtitle="Recent group actions (immutable record)">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Actor</th><th className="py-2 pr-3">Action</th><th className="py-2 pr-3">Entity</th></tr></thead>
                      <tbody>
                        {auditLogs.map((l:any)=>{
                          let meta = '';
                          try { const m = l.metadata ? JSON.parse(l.metadata) : null; if (m?.reason) meta = m.reason; else if (m?.previousStatus && m?.status) meta = `${m.previousStatus} ? ${m.status}`; } catch {}
                          return (
                          <tr key={l.id} className="border-b last:border-0">
                            <td className="py-2 pr-3 whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</td>
                            <td className="py-2 pr-3">{l.actor?.name || 'System'}</td>
                            <td className="py-2 pr-3 font-medium">{l.action}</td>
                            <td className="py-2 pr-3 text-xs text-slate-500">
                              <div>{l.entityType}{l.entityId ? ` #${l.entityId.slice(-6)}` : ''}</div>
                              {meta && <div className="text-[11px] text-slate-400 mt-0.5 max-w-[260px] truncate" title={meta}>{meta}</div>}
                            </td>
                          </tr>
                        );})}
                        {auditLogs.length===0 && <tr><td className="py-3 text-slate-500" colSpan={4}>No audit logs.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}
            {tab === "members" && (
              <div className="space-y-5">
                <Card title="Members" subtitle="Group-scoped membership (a user can belong to multiple groups)">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-slate-500 border-b"><th className="py-2 pr-3">Member no</th><th className="py-2 pr-3">Name</th><th className="py-2 pr-3">Phone</th><th className="py-2 pr-3">Role</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">Action</th></tr></thead>
                      <tbody>
                        {members.map((m:any)=>(
                          <tr key={m.id} className="border-b last:border-0">
                            <td className="py-2 pr-3 font-medium">{m.memberNo || "-"}</td>
                            <td className="py-2 pr-3">
                              <div className="font-medium text-slate-900">{m.user?.name}</div>
                              <div className="text-[11px] text-slate-400">{[m.nationalId ? `ID: ${m.nationalId}` : null, m.nextOfKinName ? `NOK: ${m.nextOfKinName}${m.nextOfKinPhone ? ' ('+m.nextOfKinPhone+')' : ''}` : null, m.beneficiaryName ? `Ben: ${m.beneficiaryName}${m.beneficiaryRelation ? ' ('+m.beneficiaryRelation+')' : ''}` : null].filter(Boolean).join(' ? ') || '?'}</div>
                            </td>
                            <td className="py-2 pr-3">{m.user?.phone}</td>
                            <td className="py-2 pr-3">
                              {canManage ? (
                                <select
                                  value={m.role?.id || ''}
                                  onChange={async (e)=>{
                                    const newRoleId = e.target.value || null;
                                    const role = roles.find((x:any)=>x.id===newRoleId);
                                    const reason = window.prompt(`Reason to change role for ${m.user?.name || 'member'} to ${role?.name || 'No role'} (required):`);
                                    if (reason === null) { await loadAll(); return; }
                                    if (reason.trim().length < 3) { setError('A reason (min 3 characters) is required.'); await loadAll(); return; }
                                    if (!window.confirm(`Submit role-change approval request for ${m.user?.name || 'member'}?`)) { await loadAll(); return; }
                                    try {
                                      await api<any>(`/api/groups/${groupId}/approvals`, { method:'POST', body: JSON.stringify({ actionType:'MEMBER_ROLE_CHANGE', entityId: m.id, reason: reason.trim(), payload:{ roleId: newRoleId, roleName: role?.name || null, memberName: m.user?.name || null } }) });
                                      setNotice('Role change submitted for approval.');
                                      await loadAll();
                                    } catch(err:any) { setError(err.message); await loadAll(); }
                                  }}
                                  className="text-xs border border-slate-300 rounded px-2 py-1 bg-white"
                                >
                                  <option value="">Member (no role)</option>
                                  {roles.map((r:any)=>(<option key={r.id} value={r.id}>{r.name}</option>))}
                                </select>
                              ) : (m.role?.name || "Member")}
                            </td>
                            <td className="py-2 pr-3">
                              <span className={`text-xs px-2 py-1 rounded-full font-semibold ${m.status==='ACTIVE'?'bg-emerald-100 text-emerald-800':m.status==='SUSPENDED'?'bg-amber-100 text-amber-800':'bg-slate-200 text-slate-700'}`}>{m.status}</span>
                              {m.statusChangedAt && <div className="text-[11px] text-slate-400 mt-1">{new Date(m.statusChangedAt).toLocaleDateString()}</div>}
                            </td>
                            <td className="py-2 pr-3">{canManage && (
                              <div className="flex gap-1 flex-wrap">
                                <button onClick={()=>editMemberProfile(m)} className="text-xs px-2 py-1 rounded border border-slate-300 text-slate-700">Edit</button>
                                <button onClick={()=>setMemberHistoryId(memberHistoryId===m.id ? null : m.id)} className="text-xs px-2 py-1 rounded border border-slate-300 text-slate-700">{memberHistoryId===m.id ? 'Hide history' : 'History'}</button>
                                {m.user?.id !== user.id && m.status !== 'ACTIVE' && <button onClick={()=>changeMemberStatus(m,'ACTIVE')} className="text-xs px-2 py-1 rounded border border-emerald-200 text-emerald-800">Activate</button>}
                                {m.user?.id !== user.id && m.status === 'ACTIVE' && <button onClick={()=>changeMemberStatus(m,'SUSPENDED')} className="text-xs px-2 py-1 rounded border border-amber-200 text-amber-800">Suspend</button>}
                                {m.user?.id !== user.id && m.status !== 'EXITED' && <button onClick={()=>changeMemberStatus(m,'EXITED')} className="text-xs px-2 py-1 rounded border border-rose-200 text-rose-800">Exit</button>}
                                {m.status==='EXITED' && <button onClick={()=>recordExitSettlement(m)} className="text-xs px-2 py-1 rounded border border-amber-300 text-amber-900">Settle exit</button>}
                              </div>
                            )}{m.statusReason && <div className="text-[11px] text-slate-400 mt-1 max-w-[260px]"><span className="font-medium">Reason:</span> {m.statusReason}</div>}
                            {m.status==='EXITED' && <div className="text-[11px] text-slate-500 mt-1">{m.exitSettledAt ? `Settled: ${fmtKsh(m.exitSettlementAmount||0)} on ${new Date(m.exitSettledAt).toLocaleDateString()}` : 'Exit settlement: pending'}</div>}
                            {memberHistoryId===m.id && (
                              <div className="mt-2 p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] max-w-[320px]">
                                <div className="font-semibold text-slate-700 mb-1">Status/profile history</div>
                                {auditLogs.filter((l:any)=>l.entityType==='GroupMember' && l.entityId===m.id).slice(0,6).map((l:any)=>{
                                  let reason=''; try { const md=l.metadata?JSON.parse(l.metadata):null; reason = md?.reason || (md?.previousStatus && md?.status ? `${md.previousStatus} ? ${md.status}` : ''); } catch {}
                                  return <div key={l.id} className="py-1 border-b last:border-0 border-slate-200"><div className="text-slate-700">{l.action.replace(/_/g,' ')}</div><div className="text-slate-400">{new Date(l.createdAt).toLocaleString()}{l.actor?.name ? ` ? ${l.actor.name}` : ''}</div>{reason && <div className="text-slate-500">Reason: {reason}</div>}</div>;
                                })}
                                {auditLogs.filter((l:any)=>l.entityType==='GroupMember' && l.entityId===m.id).length===0 && <div className="text-slate-400">No history yet.</div>}
                              </div>
                            )}</td>
                          </tr>
                        ))}
                        {members.length===0 && <tr><td className="py-3 text-slate-500" colSpan={6}>No members.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </Card>

                {canManage && (
                  <Card title="Add member" subtitle="Adds an existing user by phone, or creates a new user (dev returns temp password)">
                    <form onSubmit={submitMember} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <label className="block text-sm"><span className="text-slate-700">Full name</span><input value={newMemberName} onChange={e=>setNewMemberName(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Phone</span><input value={newMemberPhone} onChange={e=>setNewMemberPhone(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="07..." /></label>
                      <label className="block text-sm"><span className="text-slate-700">Role</span><select value={newMemberRoleId} onChange={e=>setNewMemberRoleId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2">{roles.map((r:any)=>(<option key={r.id} value={r.id}>{r.name}</option>))}</select></label>
                      <label className="block text-sm"><span className="text-slate-700">Member no (optional)</span><input value={newMemberNo} onChange={e=>setNewMemberNo(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm"><span className="text-slate-700">National ID (optional)</span><input value={newMemberNationalId} onChange={e=>setNewMemberNationalId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Next of kin (optional)</span><input value={newMemberNextOfKinName} onChange={e=>setNewMemberNextOfKinName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Next of kin phone (optional)</span><input value={newMemberNextOfKinPhone} onChange={e=>setNewMemberNextOfKinPhone(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Beneficiary name (optional)</span><input value={newMemberBeneficiaryName} onChange={e=>setNewMemberBeneficiaryName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Beneficiary phone (optional)</span><input value={newMemberBeneficiaryPhone} onChange={e=>setNewMemberBeneficiaryPhone(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" /></label>
                      <label className="block text-sm"><span className="text-slate-700">Beneficiary relation (optional)</span><input value={newMemberBeneficiaryRelation} onChange={e=>setNewMemberBeneficiaryRelation(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" placeholder="Spouse, child..." /></label>
                      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={inviteMode} onChange={e=>setInviteMode(e.target.checked)} /> <span className="text-slate-700">Invite mode (mark as INVITED until accepted)</span></label>
                      <div className="flex items-end"><button disabled={addingMember} className="w-full px-4 py-2.5 rounded-xl bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-60">{addingMember?"Saving...":(inviteMode?"Send invite":"Add member")}</button></div>
                    </form>
                  </Card>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <footer className="max-w-7xl mx-auto px-4 pb-8 pt-2 text-xs text-slate-500">
        Jumuika MVP foundation â€¢ Manual contribution recording â€¢ Double-entry ledger â€¢ M-Pesa STK push: future add-on
      </footer>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white/10 rounded-xl p-3 border border-white/10">
      <div className="text-emerald-100 text-xs">{label}</div>
      <div className="mt-1 font-bold text-lg">{value}</div>
    </div>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: any }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
      <div className="mb-4">
        <h2 className="font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

















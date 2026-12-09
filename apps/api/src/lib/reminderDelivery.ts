import { prisma } from "./prisma.js";

export type ReminderPayload = {
  obligationId: string;
  memberId?: string | null;
  memberName?: string | null;
  phone?: string | null;
  planName?: string | null;
  periodLabel: string;
  amountDue: number;
  amountPaid: number;
  outstanding: number;
  penaltyAppliedNow?: number;
  message: string;
};

function asJson(v: unknown) {
  try { return JSON.stringify(v ?? {}); } catch { return "{}"; }
}

export async function logReminderDeliveries(args: {
  groupId: string;
  reminders: ReminderPayload[];
  channel?: "LOG" | "WEBHOOK";
}) {
  const channel = args.channel || (process.env.REMINDER_WEBHOOK_URL ? "WEBHOOK" : "LOG");
  const webhook = process.env.REMINDER_WEBHOOK_URL;
  const results: any[] = [];

  for (const r of args.reminders) {
    let status = "LOGGED";
    let error: string | null = null;
    let providerRef: string | null = null;
    let destination = r.phone || null;

    if (channel === "WEBHOOK") {
      if (!webhook) {
        status = "SKIPPED";
        error = "REMINDER_WEBHOOK_URL not configured";
      } else {
        try {
          const resp = await fetch(webhook, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              ...(process.env.REMINDER_WEBHOOK_SECRET ? { "x-jumuika-secret": process.env.REMINDER_WEBHOOK_SECRET } : {}),
            },
            body: JSON.stringify({ type: "contribution_reminder", groupId: args.groupId, reminder: r }),
          });
          const text = await resp.text().catch(() => "");
          if (!resp.ok) {
            status = "FAILED";
            error = `Webhook ${resp.status}: ${text.slice(0, 500)}`;
          } else {
            status = "SENT";
            providerRef = text.slice(0, 200) || null;
          }
        } catch (e: any) {
          status = "FAILED";
          error = String(e?.message || e).slice(0, 500);
        }
      }
    } else {
      console.log("[reminder]", JSON.stringify({ groupId: args.groupId, to: r.phone, member: r.memberName, plan: r.planName, period: r.periodLabel, outstanding: r.outstanding, message: r.message }));
    }

    const row = await (prisma as any).reminderDeliveryLog.create({
      data: {
        groupId: args.groupId,
        obligationId: r.obligationId,
        memberId: r.memberId || null,
        channel,
        destination,
        message: r.message,
        payload: asJson(r),
        status,
        providerRef,
        error,
      },
    });
    results.push({ id: row.id, status, obligationId: r.obligationId });
  }

  return { channel, count: results.length, results };
}

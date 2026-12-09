import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";
import { runContributionCycleGeneration, runContributionReminderScan } from "../src/modules/contributions/router.js";

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  return process.argv[i + 1];
}
function has(name: string) { return process.argv.includes(`--${name}`); }

async function main() {
  const groupId = arg("groupId");
  const periodLabel = arg("period");
  const applyPenalties = has("apply-penalties") || (process.env.SCHEDULER_APPLY_PENALTIES || "false").toLowerCase() === "true";
  const sendReminders = !has("no-send-reminders") && (process.env.SCHEDULER_SEND_REMINDERS || "true").toLowerCase() !== "false";
  const forceResend = has("force-resend");
  const cooldownHoursArg = arg("cooldown-hours");
  const cooldownHours = cooldownHoursArg !== undefined ? Number(cooldownHoursArg) : undefined;
  const groups = groupId ? [{ id: groupId }] : await prisma.group.findMany({ select: { id: true, name: true } });
  if (!groups.length) { console.log("No groups found."); return; }
  for (const g of groups as any[]) {
    const gen = await runContributionCycleGeneration({ groupId: g.id, actorId: null, periodLabel });
    const scan = await runContributionReminderScan({ groupId: g.id, actorId: null, periodLabel, applyPenalties, sendReminders, forceResend, cooldownHours });
    console.log(JSON.stringify({ groupId: g.id, name: g.name, generation: gen, scan: { ...scan, reminders: undefined, reminderCount: scan.reminders?.length || 0 } }));
  }
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(async () => { await prisma.$disconnect(); });

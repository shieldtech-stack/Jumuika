import { prisma } from "./prisma.js";
import { runContributionCycleGeneration, runContributionReminderScan } from "../modules/contributions/router.js";

const SCHEDULER_ENABLED = (process.env.SCHEDULER_ENABLED || "false").toLowerCase() === "true";
const SCHEDULER_INTERVAL_MINUTES = Math.max(1, Number(process.env.SCHEDULER_INTERVAL_MINUTES || 60));
const SCHEDULER_APPLY_PENALTIES = (process.env.SCHEDULER_APPLY_PENALTIES || "false").toLowerCase() === "true";
const SCHEDULER_SEND_REMINDERS = (process.env.SCHEDULER_SEND_REMINDERS || "true").toLowerCase() !== "false";

let timer: NodeJS.Timeout | null = null;
let running = false;

async function runOnce() {
  if (running) return;
  running = true;
  const started = Date.now();
  try {
    const groups = await prisma.group.findMany({ select: { id: true, name: true } });
    for (const g of groups) {
      try {
        await runContributionCycleGeneration({ groupId: g.id, actorId: null });
        await runContributionReminderScan({ groupId: g.id, actorId: null, applyPenalties: SCHEDULER_APPLY_PENALTIES, sendReminders: SCHEDULER_SEND_REMINDERS });
      } catch (e: any) {
        console.error("[scheduler] group run failed", { groupId: g.id, name: g.name, error: e?.message || e });
      }
    }
    console.log(`[scheduler] run complete groups=${groups.length} ms=${Date.now() - started}`);
  } catch (e: any) {
    console.error("[scheduler] run failed", e?.message || e);
  } finally {
    running = false;
  }
}

export function startScheduler() {
  if (!SCHEDULER_ENABLED) {
    console.log("[scheduler] disabled (set SCHEDULER_ENABLED=true to enable in-process scheduler)");
    return;
  }
  if (timer) return;
  console.log(`[scheduler] enabled intervalMinutes=${SCHEDULER_INTERVAL_MINUTES} applyPenalties=${SCHEDULER_APPLY_PENALTIES} sendReminders=${SCHEDULER_SEND_REMINDERS}`);
  // Run shortly after boot, then on interval.
  setTimeout(() => { void runOnce(); }, 5000);
  timer = setInterval(() => { void runOnce(); }, SCHEDULER_INTERVAL_MINUTES * 60 * 1000);
}

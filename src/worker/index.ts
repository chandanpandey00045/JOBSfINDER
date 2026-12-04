import "dotenv/config";

// Imported after dotenv so configuration is present when modules initialise.
const { tick } = await import("../server/automation/scheduler");
const { db } = await import("../server/db");

const interval = Math.max(5, Number(process.env.WORKER_INTERVAL_SECONDS) || 20) * 1000;
let stopping = false;
let wake = () => {};
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopping = true;
    wake();
  });
}

console.log(`JobPilot worker started (every ${interval / 1000}s).`);
while (!stopping) {
  try {
    const processed = await tick();
    if (processed) console.log(`${new Date().toISOString()} processed ${processed} task(s)`);
  } catch (error) {
    console.error("Worker tick failed", error instanceof Error ? error.message : error);
  }
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, interval);
    wake = () => {
      clearTimeout(timer);
      resolve();
    };
    if (stopping) wake();
  });
}
await db.$disconnect();
console.log("Worker stopped.");

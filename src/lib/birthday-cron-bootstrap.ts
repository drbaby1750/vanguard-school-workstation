import { runDailyBirthdayAutomation } from '@/lib/birthday-scheduler';

const globalForScheduler = globalThis as unknown as {
  __vswBirthdaySchedulerStarted?: boolean;
};

export function startBirthdayBackgroundScheduler() {
  if (globalForScheduler.__vswBirthdaySchedulerStarted) {
    return;
  }
  if (process.env.DISABLE_BIRTHDAY_SCHEDULER === '1') {
    return;
  }

  globalForScheduler.__vswBirthdaySchedulerStarted = true;

  const runSafely = async () => {
    try {
      await runDailyBirthdayAutomation({
        triggerSource: 'STARTUP_CATCHUP',
      });
    } catch (err) {
      // Fail gracefully without crashing Next.js server process
      console.error('[BirthdayScheduler] Background check failed:', err);
    }
  };

  // Run initial delayed check after server warms up, then check every 30 minutes
  const initialTimer = setTimeout(() => {
    void runSafely();
  }, 20_000);
  if (typeof initialTimer.unref === 'function') {
    initialTimer.unref();
  }

  const intervalTimer = setInterval(() => {
    void runSafely();
  }, 30 * 60 * 1000);
  if (typeof intervalTimer.unref === 'function') {
    intervalTimer.unref();
  }
}

export async function register() {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    const { startBirthdayBackgroundScheduler } = await import(
      '@/lib/birthday-cron-bootstrap'
    );
    startBirthdayBackgroundScheduler();
  }
}

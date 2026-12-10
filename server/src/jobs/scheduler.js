import cron from 'node-cron';
import { Launch } from '../models/Launch.js';
import { Apod } from '../models/Apod.js';
import { SpaceWeather } from '../models/SpaceWeather.js';
import { syncLaunches, syncApod, syncSpaceWeather } from '../services/spaceSync.service.js';

const scheduledTasks = [];

/**
 * Performs a non-blocking initial sync if any core space collection is empty
 * or today's UTC APOD has not yet been ingested.
 */
async function warmInitialSpaceData() {
  try {
    const todayUtc = new Date().toISOString().slice(0, 10);
    const [launchCount, todayApod, weatherCount] = await Promise.all([
      Launch.estimatedDocumentCount(),
      Apod.exists({ date: todayUtc }),
      SpaceWeather.estimatedDocumentCount()
    ]);

    const tasks = [];
    if (launchCount === 0) tasks.push(syncLaunches('cron'));
    if (!todayApod) tasks.push(syncApod('cron'));
    if (weatherCount === 0) tasks.push(syncSpaceWeather('cron'));

    if (tasks.length > 0) {
      console.info(`[CRON] Running initial warm-up sync for ${tasks.length} space source(s)...`);
      await Promise.allSettled(tasks);
    }
  } catch (err) {
    console.error('[CRON] Initial warm-up check failed:', err?.message || err);
  }
}

/**
 * Registers background node-cron sync workers and triggers initial warm-up.
 */
export function initScheduler() {
  if (scheduledTasks.length > 0) {
    return;
  }

  // Every 15 minutes: NOAA SWPC Kp-index & flares + NASA DONKI solar events
  scheduledTasks.push(
    cron.schedule('*/15 * * * *', () => {
      void syncSpaceWeather('cron');
    })
  );

  // Every 30 minutes: Launch Library 2 v2.3.0 upcoming launches
  scheduledTasks.push(
    cron.schedule('*/30 * * * *', () => {
      void syncLaunches('cron');
    })
  );

  // Daily at 00:05 UTC: NASA APOD
  scheduledTasks.push(
    cron.schedule(
      '5 0 * * *',
      () => {
        void syncApod('cron');
      },
      { timezone: 'UTC' }
    )
  );

  console.info('[CRON] Scheduled space sync workers (weather: 15m, launches: 30m, apod: 00:05 UTC)');
  void warmInitialSpaceData();
}

/**
 * Stops all active cron tasks cleanly during graceful shutdown.
 */
export function stopScheduler() {
  while (scheduledTasks.length > 0) {
    const task = scheduledTasks.pop();
    task.stop();
  }
}

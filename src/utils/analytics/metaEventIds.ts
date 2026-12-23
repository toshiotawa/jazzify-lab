/** Shared browser/server event_id formulas for Meta Pixel + CAPI deduplication. */

export const metaCompleteRegistrationEventId = (userId: string): string =>
  `complete_registration_${userId}`;

export const metaStartTrialEventId = (userId: string): string =>
  `start_trial_${userId}`;

/** First paid Subscribe conversion (once per user). */
export const metaSubscribeEventId = (userId: string): string =>
  `subscribe_${userId}`;

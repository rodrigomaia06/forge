import type { Messages } from '../messages';

export const notifications: Messages['notifications'] = {
  restCompleteTitle: 'Repos terminé',
  restCompleteBody: 'Repos de {duration} terminé. On reprend.',
  restChannel: 'Alertes du minuteur de repos',
  reminderChannel: 'Rappels Forge',
  workoutOpenTitle: 'Séance toujours en cours',
  workoutOpenBody: 'Ta séance Forge t’attend.',
  liveLabel: 'Repos',
  liveResting: 'Repos en cours…',
  liveChannel: 'Compte à rebours du repos',
  liveChannelDescription: 'Un compte à rebours en direct pendant le repos entre les séries.',
};

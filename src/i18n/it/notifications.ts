import type { Messages } from '../messages';

export const notifications: Messages['notifications'] = {
  restCompleteTitle: 'Recupero terminato',
  restCompleteBody: 'Recupero di {duration} terminato. Si riparte.',
  restChannel: 'Avvisi del timer di recupero',
  reminderChannel: 'Promemoria di Forge',
  workoutOpenTitle: 'Allenamento ancora aperto',
  workoutOpenBody: 'Il tuo allenamento su Forge ti aspetta.',
  liveLabel: 'Recupero',
  liveResting: 'In recupero…',
  liveChannel: 'Conto alla rovescia del recupero',
  liveChannelDescription: 'Un conto alla rovescia in tempo reale mentre recuperi tra le serie.',
};

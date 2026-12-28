import type { Messages } from '../messages';

export const notifications: Messages['notifications'] = {
  restCompleteTitle: 'Descanso terminado',
  restCompleteBody: 'Descanso de {duration} terminado. A seguir entrenando.',
  restChannel: 'Alertas del temporizador de descanso',
  reminderChannel: 'Recordatorios de Forge',
  workoutOpenTitle: 'Entrenamiento aún abierto',
  workoutOpenBody: 'Tu entrenamiento de Forge te espera.',
  liveLabel: 'Descanso',
  liveResting: 'Descansando…',
  liveChannel: 'Cuenta atrás del descanso',
  liveChannelDescription: 'Una cuenta atrás en directo mientras descansas entre series.',
};

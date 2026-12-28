import type { Messages } from '../messages';

export const notifications: Messages['notifications'] = {
  restCompleteTitle: 'Descanso terminado',
  restCompleteBody: 'Descanso de {duration} terminado. Volta ao treino.',
  restChannel: 'Alertas do temporizador de descanso',
  reminderChannel: 'Lembretes do Forge',
  workoutOpenTitle: 'Treino ainda aberto',
  workoutOpenBody: 'O teu treino no Forge está à tua espera.',
  liveLabel: 'Descanso',
  liveResting: 'A descansar…',
  liveChannel: 'Contagem do descanso',
  liveChannelDescription: 'Uma contagem em direto enquanto descansas entre séries.',
};

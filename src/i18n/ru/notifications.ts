import type { Messages } from '../messages';

export const notifications: Messages['notifications'] = {
  restCompleteTitle: 'Отдых окончен',
  restCompleteBody: 'Отдых {duration} завершён. Пора продолжать.',
  restChannel: 'Сигналы таймера отдыха',
  reminderChannel: 'Напоминания Forge',
  workoutOpenTitle: 'Тренировка не завершена',
  workoutOpenBody: 'Тренировка в Forge ждёт продолжения.',
  liveLabel: 'Отдых',
  liveResting: 'Отдых…',
  liveChannel: 'Обратный отсчёт отдыха',
  liveChannelDescription: 'Обратный отсчёт во время отдыха между подходами.',
};

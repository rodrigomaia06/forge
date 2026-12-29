// What ExerciseBrowserScreen asks of the installed navigation package: `push` opens the page that `preload` made ready,
// and the reset on closing the list drops one that nobody opened, without touching the open pages.
import { CommonActions, StackActions, StackRouter } from '@react-navigation/routers';
import { expect, test } from '@playwright/test';

type Params = { ExerciseBrowser: undefined; ExerciseInfo: { exercise: { id: string } } };
type Action = Parameters<ReturnType<typeof StackRouter>['getStateForAction']>[1];

const router = StackRouter({});
const options = {
  routeNames: ['ExerciseBrowser', 'ExerciseInfo'] as (keyof Params)[],
  routeParamList: { ExerciseBrowser: undefined, ExerciseInfo: undefined },
  routeGetIdList: {},
};
const params = (id: string) => ({ exercise: { id } });

type State = ReturnType<typeof router.getInitialState>;
const act = (state: State, action: Action) => {
  const next = router.getStateForAction(state, action, options);
  expect(next).not.toBeNull();
  return next as State;
};
const waiting = () =>
  act(router.getInitialState(options), CommonActions.preload('ExerciseInfo', params('ab-wheel-rollout')));

test('push opens the waiting page with the chosen exercise', () => {
  const before = waiting();
  expect(before.routes.map(({ name }) => name)).toEqual(['ExerciseBrowser']);
  expect(before.preloadedRoutes).toHaveLength(1);

  const after = act(before, StackActions.push('ExerciseInfo', params('lat-pulldown')));
  expect(after.routes).toHaveLength(2);
  expect(after.routes[1].key).toBe(before.preloadedRoutes[0].key);
  expect(after.routes[1].params).toEqual(params('lat-pulldown'));
  expect(after.preloadedRoutes).toEqual([]);
});

test('closing the list drops the waiting page and leaves the open ones', () => {
  const before = waiting();
  const without = { ...before, preloadedRoutes: [] };
  const after = act(before, CommonActions.reset(without));
  expect(after.preloadedRoutes).toEqual([]);
  expect(after.routes).toEqual(before.routes);
  expect(after.index).toBe(before.index);
});

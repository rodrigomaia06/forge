/** Keeps a set field focused inside a review sheet clear of the number keyboard. */
import { useMemo, useRef } from 'react';
import type { ScrollView } from 'react-native';

import { useFocusedSetKeyboardLift } from './useFocusedSetKeyboardLift';

export function useReviewSheetKeyboardLift() {
  const scrollRef = useRef<ScrollView>(null);
  const scrollable = useRef(
    useMemo(() => ({
      scrollToOffset: ({ offset, animated }: { offset: number; animated?: boolean }) =>
        scrollRef.current?.scrollTo({ y: offset, animated }),
    }), []),
  );
  const { onSetInputFocus, onScrollOffsetChange } = useFocusedSetKeyboardLift(scrollable);
  return { scrollRef, onSetInputFocus, onScrollOffsetChange };
}

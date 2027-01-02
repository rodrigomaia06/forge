import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { forgeMotion } from '../../theme/motion';

/** A list's loading spinner. It waits before showing and holds its place meanwhile. */
export function ForgeListSpinner({ color }: { color: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), forgeMotion.spinnerDelay);
    return () => clearTimeout(timer);
  }, []);
  // The height of the small indicator.
  return <View style={{ height: 20 }}>{shown && <ActivityIndicator size="small" color={color} />}</View>;
}

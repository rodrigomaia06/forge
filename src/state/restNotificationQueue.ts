/** Serializes one native notification ID and discards requests superseded before they start. */
export function createRestNotificationQueue() {
  let latest = 0;
  let queue = Promise.resolve();
  return (replace: (isCurrent: () => boolean) => Promise<void>, onError: () => void): void => {
    const revision = ++latest;
    const isCurrent = () => revision === latest;
    queue = queue
      .then(async () => { if (isCurrent()) await replace(isCurrent); })
      .catch(() => { if (isCurrent()) onError(); });
  };
}

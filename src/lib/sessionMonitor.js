// Serialize polling and focus checks so an older failure cannot replace a success.
export function createSessionMonitor({ loadUser, onUser, onError, onInvalid }) {
  let stopped = false;
  let pending = null;
  return {
    refresh() {
      if (stopped) return Promise.resolve();
      if (pending) return pending;
      pending = Promise.resolve().then(loadUser).then((user) => {
        if (!stopped) onUser(user);
      }).catch((error) => {
        if (stopped) return;
        if (error?.status === 401) {
          stopped = true;
          onInvalid(error);
        } else {
          onError(error);
        }
      }).finally(() => { pending = null; });
      return pending;
    },
    stop() { stopped = true; }
  };
}

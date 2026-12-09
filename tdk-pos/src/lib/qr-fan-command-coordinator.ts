export type QrFanPowerState = "on" | "off";

export function createQrFanCommandCoordinator(options: {
  send: (state: QrFanPowerState) => Promise<QrFanPowerState>;
  onOptimisticStateChange: (state: QrFanPowerState | null) => void;
  onConfirmedStateChange: (state: QrFanPowerState) => void;
  onError: (error: unknown | null) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  let confirmedState: QrFanPowerState | null = null;
  let desiredState: QrFanPowerState | null = null;
  let queuedState: QrFanPowerState | null = null;
  let worker: Promise<void> | null = null;

  const startWorker = () => {
    if (worker) return;
    options.onBusyChange(true);
    const work = (async () => {
      let terminalError: unknown | null = null;
      while (queuedState !== null) {
        const target = queuedState;
        queuedState = null;
        if (target === confirmedState) {
          terminalError = null;
          continue;
        }
        try {
          const actualState = await options.send(target);
          if (actualState !== target) throw new Error("선풍기 실제 상태를 요청한 값과 일치하는지 확인하지 못했습니다.");
          confirmedState = actualState;
          options.onConfirmedStateChange(actualState);
          terminalError = null;
        } catch (error) {
          terminalError = error;
        }
      }
      desiredState = null;
      options.onOptimisticStateChange(null);
      options.onError(terminalError);
    })();
    worker = work.finally(() => {
      worker = null;
      options.onBusyChange(false);
      if (queuedState !== null) startWorker();
    });
  };

  return {
    select(state: QrFanPowerState) {
      if ((desiredState ?? confirmedState) === state) return false;
      desiredState = state;
      queuedState = state;
      options.onOptimisticStateChange(state);
      if (!worker) startWorker();
      return true;
    },
    observe(state: QrFanPowerState | "unknown") {
      if (worker || desiredState !== null) return false;
      confirmedState = state === "unknown" ? null : state;
      return true;
    },
    isBusy() {
      return worker !== null || queuedState !== null;
    },
    whenIdle() {
      return worker ?? Promise.resolve();
    },
  };
}

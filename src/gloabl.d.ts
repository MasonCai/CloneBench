declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type -- redux devtools compose shim
    __REDUX_DEVTOOLS_EXTENSION_COMPOSE__: Function;
    // Global toastr notifier set up by the OVE layer.
    toastr?: {
      success?: (msg: string) => void;
      error?: (msg: string) => void;
      warning?: (msg: string) => void;
      info?: (msg: string) => void;
    };
  }
}

declare module "@teselagen/ui" {}

export {};

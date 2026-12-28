import type { EncapBridgeApi } from '../shared/ipc';

declare global {
  interface Window {
    encapApi: EncapBridgeApi;
  }
}

export {};

import { ref, shallowRef, type Ref } from 'vue';
import { Initiator, type CreateSessionOptions } from '@cmts-dev/carmentis-relay-client';
import type { ConnectionStatus } from '../types';

export interface CarmentisSession {
  initiator: Ref<Initiator | null>;
  sessionId: Ref<string>;
  symKey: Ref<string>;
  connectionStatus: Ref<ConnectionStatus>;
  messages: Ref<any[]>;
  error: Ref<Error | null>;
  createSession: (
    relayUrl: string,
    onSessionReadyCallback?: () => void,
    options?: CreateSessionOptions,
  ) => Promise<void>;
  sendRequest: (request: any) => Promise<void>;
  closeSession: (reason?: string) => Promise<void>;
  getDeepLink: () => string;
}

export function useCarmentisSession(): CarmentisSession {
  const initiator = shallowRef<Initiator | null>(null);
  const sessionId = ref('');
  const symKey = ref('');
  const connectionStatus = ref<ConnectionStatus>('unset');
  const messages = ref<any[]>([]);
  const error = ref<Error | null>(null);
  const relayUrl = ref('');

  const toError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));

  const createSession = async (
    url: string,
    onSessionReadyCallback?: () => void,
    options?: CreateSessionOptions,
  ) => {
    relayUrl.value = url;
    error.value = null;
    const client = await Initiator.createSession(url, options);
    initiator.value = client;
    sessionId.value = client.getSessionId();
    symKey.value = client.getKey();

    // Handlers are registered before init() so that no event is missed.
    client
      .onMessage((message) => {
        messages.value.push(message);
      })
      .onError((e) => {
        error.value = e;
      })
      .onSessionReady(() => {
        connectionStatus.value = 'connected';
        onSessionReadyCallback?.();
      })
      .onPeerReconnected(() => {
        connectionStatus.value = 'connected';
      })
      .onPeerDisconnected(() => {
        // The session stays open during the peer's grace period.
        connectionStatus.value = 'ready';
      })
      .onDisconnected(() => {
        connectionStatus.value = 'reconnecting';
      })
      .onReconnected(({ peerConnected }) => {
        connectionStatus.value = peerConnected ? 'connected' : 'ready';
      })
      .onSessionClosed(() => {
        connectionStatus.value = 'disconnected';
      })
      .onClose(() => {
        connectionStatus.value = 'disconnected';
      });

    await client.init();
    // Do not overwrite a status set by a handler during the handshake.
    if (connectionStatus.value === 'unset') {
      connectionStatus.value = 'ready';
    }
  };

  const sendRequest = async (request: any) => {
    if (!initiator.value) return;
    try {
      await initiator.value.send(request);
    } catch (e) {
      error.value = toError(e);
    }
  };

  // Closes the session for both peers (relay-client v2 semantics).
  const closeSession = async (reason?: string) => {
    const client = initiator.value;
    if (!client || connectionStatus.value === 'disconnected') return;
    connectionStatus.value = 'disconnected';
    try {
      await client.close(reason);
    } catch (e) {
      error.value = toError(e);
    }
  };

  const getDeepLink = () => {
    return `cmts://connect/carmentis-relay?relay=${relayUrl.value}&sessionId=${sessionId.value}&symKey=${symKey.value}`;
  };

  return {
    initiator,
    sessionId,
    symKey,
    connectionStatus,
    messages,
    error,
    createSession,
    sendRequest,
    closeSession,
    getDeepLink,
  };
}

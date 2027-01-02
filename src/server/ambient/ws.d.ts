declare module 'ws' {
  export class WebSocket extends import('events').EventEmitter {
    static readonly CONNECTING: 0;
    static readonly OPEN: 1;
    static readonly CLOSING: 2;
    static readonly CLOSED: 3;
    readonly readyState: number;
    send(data: string | Buffer | ArrayBuffer | ArrayBufferView, cb?: (err?: Error) => void): void;
    ping(data?: unknown, mask?: boolean, cb?: (err: Error) => void): void;
    terminate(): void;
    close(code?: number, data?: string | Buffer): void;
    on(event: 'message', listener: (data: Buffer, isBinary: boolean) => void): this;
    on(event: 'close', listener: (code: number, reason: Buffer) => void): this;
    on(event: 'pong', listener: (data: Buffer) => void): this;
    on(event: 'error', listener: (err: Error) => void): this;
    on(event: string | symbol, listener: (...args: unknown[]) => void): this;
  }

  export interface PerMessageDeflateOptions {
    threshold?: number;
    serverNoContextTakeover?: boolean;
    clientNoContextTakeover?: boolean;
  }

  export interface WebSocketServerOptions {
    noServer?: boolean;
    maxPayload?: number;
    perMessageDeflate?: boolean | PerMessageDeflateOptions;
  }

  export class WebSocketServer extends import('events').EventEmitter {
    clients: Set<WebSocket>;
    constructor(options?: WebSocketServerOptions);
    handleUpgrade(
      request: import('http').IncomingMessage,
      socket: import('stream').Duplex,
      upgradeHead: Buffer,
      callback: (client: WebSocket, request: import('http').IncomingMessage) => void
    ): void;
    on(event: 'connection', listener: (ws: WebSocket, request: import('http').IncomingMessage) => void): this;
    on(event: string | symbol, listener: (...args: unknown[]) => void): this;
    emit(event: 'connection', ws: WebSocket, request: import('http').IncomingMessage): boolean;
    emit(event: string | symbol, ...args: unknown[]): boolean;
    close(cb?: (err?: Error) => void): void;
  }
}

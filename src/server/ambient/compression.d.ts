declare module 'compression' {
  function compression(options?: Record<string, unknown>): import('express').RequestHandler;
  export = compression;
}

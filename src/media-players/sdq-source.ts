// Player adapter for screens shared through screen.sdq.st (mediasoup WebRTC + socket.io).

import type { DetectedMedia } from '../shared';
import { BaseMediaSource } from './base-source';
import { MEDIA_STATE, ROOM_GONE, SDQ_REJOIN_MS } from './constants';
import type { MediasoupConsumeParams, MediasoupConsumer } from './external';
import { loadMediaScript } from './scripts';
import type { MediaSourceOptions, SdqRunState } from './types';

/**
 * Player adapter for a screen shared through screen.sdq.st, a mediasoup (WebRTC) server. It joins
 * the room as a watcher, as that site's own watch page does, with the site's copies of
 * mediasoup-client and socket.io, and plays what is shared in a video element of its own, so the
 * volume and mute work. It stays in the room while nobody is sharing and shows the screen when
 * someone starts, and joins again if the connection drops.
 */
export class SdqSource extends BaseMediaSource {
  room: string;
  origin: string;
  startedAt: number;
  box: HTMLDivElement;
  el: HTMLVideoElement;
  note: HTMLDivElement;
  run?: SdqRunState | null;
  saidWaiting?: boolean;
  retryTimer?: ReturnType<typeof setTimeout>;
  autoMuted?: boolean;
  wantMuted?: boolean;
  unmuteOnClick?: () => void;

  constructor(opts: MediaSourceOptions, media: DetectedMedia) {
    super(opts);
    this.live = true;
    this.room = media.room!;
    this.origin = media.origin!;
    this.startedAt = performance.now();
    const box = (this.box = document.createElement('div'));
    Object.assign(box.style, { position: 'relative', width: '100%', height: '100%', background: '#000' });
    const el = (this.el = document.createElement('video'));
    el.playsInline = true;
    // No autoplay: new tracks only play through tryPlay, so a paused screen stays paused.
    Object.assign(el.style, { width: '100%', height: '100%', objectFit: 'contain', background: '#000' });
    const note = (this.note = document.createElement('div'));
    Object.assign(note.style, {
      position: 'absolute',
      inset: '0',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      padding: '0 10%',
      boxSizing: 'border-box',
      color: '#ddd',
      background: '#000',
      font: '4vw sans-serif'
    });
    box.appendChild(el);
    box.appendChild(note);
    opts.container.appendChild(box);
    this.setVolume(opts.volume);
    this.setMuted(opts.muted);
    this.showNote(`Connecting to ${this.room}...`);
    this.connect();
  }

  /** Shows a message over the video, or the video when `text` is empty. */
  showNote(text: string): void {
    this.note.textContent = text || '';
    this.note.style.display = text ? 'flex' : 'none';
  }

  /** Joins the room and plays whatever is shared in it, now or later. */
  async connect(): Promise<void> {
    if (this.destroyed) return;
    this.leave();
    const run: SdqRunState = (this.run = { consumers: {}, busy: {}, closed: {} });
    const stale = () => this.destroyed || this.run !== run;
    try {
      await Promise.all([
        loadMediaScript(`${this.origin}/js/mediasoup-client.min.js`),
        loadMediaScript(`${this.origin}/socket.io/socket.io.js`)
      ]);
      if (stale()) return;
      if (!window.io || !window.mediasoupClient) throw new Error("the site's player did not load");
      const socket = (run.socket = window.io(this.origin, { reconnection: false }));
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('no answer from the server')), 15000);
        socket.on('message', m => {
          if (m && m.type === 'welcome') {
            clearTimeout(timer);
            resolve();
          }
        });
        ['connect_error', 'error'].forEach(name =>
          socket.on(name, e => {
            clearTimeout(timer);
            reject(e instanceof Error ? e : new Error(String(e)));
          })
        );
      });
      if (stale()) return;
      socket.on('disconnect', () => this.retry(run, 'the connection dropped'));
      const request = <T>(type: string, data: Record<string, unknown>): Promise<T> =>
        new Promise<T>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`${type} got no answer`)), 15000);
          socket.emit(type, data, (err, answer) => {
            clearTimeout(timer);
            err ? reject(err instanceof Error ? err : new Error(String(err))) : resolve(answer as T);
          });
        });
      await request('connectRoom', { room: this.room });
      const device = new window.mediasoupClient.Device();
      await device.load({ routerRtpCapabilities: await request('getRouterRtpCapabilities', {}) });
      const transport = (run.transport = device.createRecvTransport(
        await request('createConsumerTransport', {})
      ));
      if (stale()) return this.leave(run);
      transport.on('connect', ({ dtlsParameters }, done, fail) => {
        request('connectConsumerTransport', { dtlsParameters }).then(done, fail);
      });
      transport.on('connectionstatechange', state => {
        if (state === 'failed' || state === 'disconnected') {
          this.retry(run, `the stream's connection ${state}`);
        }
      });
      // Takes the room's video or sound if someone is sharing it. The server answers without a
      // producer (or with an error) while nobody is.
      const consume = async (kind: string): Promise<void> => {
        if (stale() || run.busy[kind] || run.consumers[kind]) return;
        run.busy[kind] = true;
        run.closed[kind] = false; // set if the sharing stops while this is under way
        let consumer: MediasoupConsumer | null = null;
        const drop = () => {
          try {
            if (consumer) consumer.close();
          } catch (e) {}
          if (consumer && run.consumers[kind] === consumer) {
            delete run.consumers[kind];
            this.showTracks(run);
          }
        };
        try {
          // The room is gone (the sharer stopped and the server closed it): a sharer starting again
          // makes a new room, which this connection isn't in and hears nothing from, so it joins again.
          const data = await request<MediasoupConsumeParams | null>('consume', {
            rtpCapabilities: device.rtpCapabilities,
            kind
          }).catch((e: unknown) => {
            const msg = String((e && (e as Error).message) || e);
            if (ROOM_GONE.test(msg)) this.retry(run, msg);
            return null;
          });
          if (stale() || !data || !data.producerId) return;
          consumer = await transport.consume({
            id: data.id,
            producerId: data.producerId,
            kind: data.kind,
            rtpParameters: data.rtpParameters
          });
          // Stopped while it was being taken: there's nothing to play, and the next start asks again.
          if (stale() || run.closed[kind]) {
            drop();
            return;
          }
          run.consumers[kind] = consumer;
          console.log(`[Screen share] ${this.room}: ${kind} started`);
          this.showTracks(run);
          // The server holds video back until it's asked for (sound comes straight away).
          if (kind === 'video') await request('resume', { kind });
        } catch (e) {
          // Not left half taken (video the server never started sending), so it's asked for again.
          drop();
          console.log(
            `[Screen share] ${this.room}: could not take the ${kind}:`,
            (e && (e as Error).message) || e
          );
        } finally {
          run.busy[kind] = false;
        }
      };
      socket.on('newProducer', m => {
        if (m && m.kind) {
          clearTimeout(run.rejoin);
          consume(m.kind);
        }
      });
      socket.on('producerClosed', m => {
        const kind = m && m.kind;
        if (kind && run.busy[kind]) run.closed[kind] = true;
        if (!kind || !run.consumers[kind]) return;
        try {
          run.consumers[kind].close();
        } catch (e) {}
        delete run.consumers[kind];
        console.log(`[Screen share] ${this.room}: ${kind} stopped`);
        this.showTracks(run);
        // Nothing left: the sharer may have stopped for good, and the server then closes the room,
        // so this connection would never hear of a new share. A fresh join a moment later waits
        // for one (retry), as Reload would. A share that comes back meanwhile cancels it.
        clearTimeout(run.rejoin);
        if (!Object.keys(run.consumers).length) {
          run.rejoin = setTimeout(() => {
            if (!stale() && !Object.keys(run.consumers).length) {
              this.retry(run, 'room does not exist (the sharing stopped)');
            }
          }, SDQ_REJOIN_MS);
        }
      });
      this.ready = true;
      this.saidWaiting = false;
      this.showTracks(run);
      await consume('video');
      await consume('audio');
      if (stale()) return; // left meanwhile: nothing would stop a poll started now
      // In case the server's word that sharing has started doesn't arrive.
      run.poll = setInterval(() => {
        consume('video');
        consume('audio');
      }, 10000);
    } catch (e) {
      const err = e as { message?: string } | null | undefined;
      this.retry(run, (err && err.message) || String(e));
    }
  }

  /** Plays the tracks this run has, or says the room is waiting when it has no picture. */
  showTracks(run: SdqRunState): void {
    if (this.destroyed || this.run !== run) return;
    const tracks = Object.values(run.consumers)
      .map(c => c.track)
      .filter((t): t is MediaStreamTrack => Boolean(t));
    this.el.srcObject = tracks.length ? new MediaStream(tracks) : null;
    this.showNote(run.consumers.video ? '' : `Waiting for ${this.room} to start sharing...`);
    if (tracks.length && !this.wantPaused) this.tryPlay();
  }

  /** Leaves the room and joins again in a few seconds. */
  retry(run: SdqRunState, why: string): void {
    if (this.destroyed || this.run !== run) return;
    // The server has no room until someone shares into it, so that's waiting, not a fault.
    const waiting = ROOM_GONE.test(String(why));
    if (!waiting || !this.saidWaiting) {
      console.log(
        `[Screen share] ${this.room}: ${waiting ? 'nobody is sharing yet, checking every 5s' : why + ', joining again in 5s'}`
      );
    }
    this.saidWaiting = waiting;
    this.leave();
    this.showNote(waiting ? `Waiting for ${this.room} to start sharing...` : `Connecting to ${this.room}...`);
    this.retryTimer = setTimeout(() => this.connect(), 5000);
  }

  /** Closes this run's (or the current run's) connection. */
  leave(run: SdqRunState | null | undefined = this.run): void {
    if (!run) return;
    // Only the current run's leaving cancels a retry: an old run's must not stop a newer one's.
    if (this.run === run) {
      clearTimeout(this.retryTimer);
      this.run = null;
      this.el.srcObject = null;
    }
    clearInterval(run.poll);
    clearTimeout(run.rejoin);
    Object.values(run.consumers).forEach(c => {
      try {
        c.close();
      } catch (e) {}
    });
    run.consumers = {};
    try {
      if (run.transport) run.transport.close();
    } catch (e) {}
    try {
      if (run.socket) run.socket.close();
    } catch (e) {}
  }

  /** Plays, muted if the browser won't start it with sound (see VideoElementSource.tryPlay). */
  tryPlay(): void {
    const p = this.el.play();
    if (p && p.catch) {
      p.catch((err: Error) => {
        if (this.destroyed || !err || err.name !== 'NotAllowedError' || this.el.muted) return;
        this.el.muted = true;
        this.el.play().catch(() => {});
        this.autoMuted = true;
        if (!this.unmuteOnClick) {
          this.unmuteOnClick = () => {
            if (this.autoMuted && !this.destroyed) {
              this.autoMuted = false;
              this.el.muted = !!this.wantMuted;
            }
          };
          document.addEventListener('pointerdown', this.unmuteOnClick, true);
          document.addEventListener('click', this.unmuteOnClick, true);
        }
        this.opts.requestClick();
      });
    }
  }

  play(): void {
    this.wantPaused = false;
    if (this.el.srcObject) this.tryPlay();
  }

  pause(): void {
    this.wantPaused = true;
    this.el.pause();
  }

  seek(): void {}

  time(): number {
    return (performance.now() - this.startedAt) / 1000;
  }

  state(): number {
    return this.wantPaused ? MEDIA_STATE.PAUSED : this.ready ? MEDIA_STATE.PLAYING : MEDIA_STATE.BUFFERING;
  }

  setVolume(v: number | string): void {
    this.el.volume = Math.max(0, Math.min(1, Number(v) / 100));
  }

  setMuted(m: boolean): void {
    this.wantMuted = !!m;
    if (!this.autoMuted) this.el.muted = !!m;
  }

  destroy(): void {
    this.destroyed = true;
    if (this.unmuteOnClick) {
      document.removeEventListener('pointerdown', this.unmuteOnClick, true);
      document.removeEventListener('click', this.unmuteOnClick, true);
    }
    clearTimeout(this.retryTimer); // a retry waiting with no run to leave
    this.leave();
    this.box.remove();
  }
}

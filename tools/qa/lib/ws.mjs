/**
 * A small WebSocket client (RFC 6455) on top of node:net.
 *
 * Why not the global WebSocket of Node: it offers "permessage-deflate" and then refuses any
 * message larger than 4 MiB after decompression. A DevTools answer with a big screenshot
 * is larger than that, and the connection would be dropped. This client offers no
 * extensions, so messages are never compressed and have no such limit.
 *
 * Only what DevTools needs: text messages, ping/pong, close, fragmentation.
 */
import { createHash, randomBytes } from 'node:crypto';
import net from 'node:net';
import { QaError } from './util.mjs';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 1024 * 1024 * 1024;

export class MiniWebSocket {
  /** Called with the text of every message. */
  onmessage = () => {};
  /** Called once when the connection ends, with a short reason. */
  onclose = () => {};
  #socket;
  #head = [];
  #frame = null;
  #fragments = [];
  #closed = false;

  /**
   * Connect and finish the HTTP upgrade.
   * @param {string} url ws://host:port/path
   * @param {{timeout?: number}} [opts]
   * @returns {Promise<MiniWebSocket>}
   */
  static connect(url, { timeout = 15000 } = {}) {
    const target = new URL(url);
    const key = randomBytes(16).toString('base64');
    return new Promise((resolve, reject) => {
      const socket = net.connect({ host: target.hostname, port: Number(target.port) || 80 });
      socket.setNoDelay(true);
      let buffered = Buffer.alloc(0);
      const fail = (message) => {
        clearTimeout(timer);
        socket.destroy();
        reject(new QaError(`${message} (${url})`));
      };
      const timer = setTimeout(() => fail(`WebSocket handshake timed out after ${timeout} ms`), timeout);
      socket.once('error', (err) => fail(`WebSocket connection failed: ${err.message}`));
      socket.once('connect', () => {
        socket.write([
          `GET ${target.pathname}${target.search} HTTP/1.1`,
          `Host: ${target.host}`,
          'Upgrade: websocket',
          'Connection: Upgrade',
          `Sec-WebSocket-Key: ${key}`,
          'Sec-WebSocket-Version: 13',
          '', '',
        ].join('\r\n'));
      });
      const onHandshake = (chunk) => {
        buffered = Buffer.concat([buffered, chunk]);
        const end = buffered.indexOf('\r\n\r\n');
        if (end < 0) return;
        socket.off('data', onHandshake);
        const headText = buffered.subarray(0, end).toString('latin1');
        const accept = createHash('sha1').update(key + GUID).digest('base64');
        if (!/^HTTP\/1\.1 101/.test(headText) || !headText.toLowerCase().includes(`sec-websocket-accept: ${accept.toLowerCase()}`)) {
          fail(`WebSocket upgrade refused: ${headText.split('\r\n')[0]}`);
          return;
        }
        clearTimeout(timer);
        socket.removeAllListeners('error');
        const ws = new MiniWebSocket(socket);
        resolve(ws);
        const rest = buffered.subarray(end + 4);
        if (rest.length) ws.#push(rest);
      };
      socket.on('data', onHandshake);
    });
  }

  constructor(socket) {
    this.#socket = socket;
    socket.on('data', (chunk) => this.#push(chunk));
    socket.on('error', (err) => this.#end(`the DevTools connection failed (${err.message})`));
    socket.on('close', () => this.#end('the DevTools connection was closed'));
  }

  /** Send one text message. */
  send(text) {
    if (this.#closed) throw new QaError('the DevTools connection is closed', { code: 'closed' });
    this.#writeFrame(0x1, Buffer.from(text, 'utf8'));
  }

  /** Close the connection. */
  close() {
    if (this.#closed) return;
    try { this.#writeFrame(0x8, Buffer.alloc(0)); } catch { /* already gone */ }
    this.#end('the DevTools connection was closed by the test tool');
    this.#socket.destroy();
  }

  #end(reason) {
    if (this.#closed) return;
    this.#closed = true;
    this.#socket.destroy();
    this.onclose(reason);
  }

  #writeFrame(opcode, payload) {
    const length = payload.length;
    const lenBytes = length < 126 ? 0 : length < 65536 ? 2 : 8;
    const head = Buffer.alloc(2 + lenBytes + 4);
    head[0] = 0x80 | opcode;
    if (length < 126) {
      head[1] = 0x80 | length;
    } else if (length < 65536) {
      head[1] = 0x80 | 126;
      head.writeUInt16BE(length, 2);
    } else {
      head[1] = 0x80 | 127;
      head.writeBigUInt64BE(BigInt(length), 2);
    }
    const mask = randomBytes(4);
    mask.copy(head, 2 + lenBytes);
    const body = Buffer.allocUnsafe(length);
    for (let i = 0; i < length; i++) body[i] = payload[i] ^ mask[i & 3];
    this.#socket.write(Buffer.concat([head, body]));
  }

  /** Feed bytes from the socket into the frame parser. */
  #push(chunk) {
    let pos = 0;
    while (pos < chunk.length && !this.#closed) {
      while (pos < chunk.length && !this.#frame) {
        this.#head.push(chunk[pos++]);
        const h = this.#head;
        if (h.length < 2) continue;
        const masked = (h[1] & 0x80) !== 0;
        const len7 = h[1] & 0x7f;
        const extra = len7 === 126 ? 2 : len7 === 127 ? 8 : 0;
        if (h.length < 2 + extra + (masked ? 4 : 0)) continue;
        const length = len7 === 126 ? (h[2] << 8) | h[3] : len7 === 127 ? Number(Buffer.from(h.slice(2, 10)).readBigUInt64BE()) : len7;
        if (length > MAX_MESSAGE || (h[0] & 0x70) !== 0) {
          this.#end('the DevTools connection sent an invalid frame');
          return;
        }
        this.#frame = {
          fin: (h[0] & 0x80) !== 0,
          opcode: h[0] & 0x0f,
          mask: masked ? Buffer.from(h.slice(2 + extra, 6 + extra)) : null,
          payload: Buffer.allocUnsafe(length),
          filled: 0,
        };
        this.#head = [];
        if (length === 0) this.#finishFrame();
      }
      if (this.#frame && pos < chunk.length) {
        const f = this.#frame;
        const n = Math.min(chunk.length - pos, f.payload.length - f.filled);
        chunk.copy(f.payload, f.filled, pos, pos + n);
        f.filled += n;
        pos += n;
        if (f.filled === f.payload.length) this.#finishFrame();
      }
    }
  }

  #finishFrame() {
    const f = this.#frame;
    this.#frame = null;
    if (f.mask) for (let i = 0; i < f.payload.length; i++) f.payload[i] ^= f.mask[i & 3];
    switch (f.opcode) {
      case 0x0: // continuation
      case 0x1: // text
      case 0x2: // binary
        this.#fragments.push(f.payload);
        if (f.fin) {
          const text = (this.#fragments.length === 1 ? this.#fragments[0] : Buffer.concat(this.#fragments)).toString('utf8');
          this.#fragments = [];
          this.onmessage(text);
        }
        break;
      case 0x8: // close
        try { this.#writeFrame(0x8, f.payload.subarray(0, 2)); } catch { /* peer is gone */ }
        this.#end('the browser closed the DevTools connection');
        break;
      case 0x9: // ping
        try { this.#writeFrame(0xa, f.payload); } catch { /* peer is gone */ }
        break;
      default: // pong and unknown control frames are ignored
        break;
    }
  }
}

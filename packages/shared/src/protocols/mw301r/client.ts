import { authenticateMw301rSession, logoutMw301rSession } from './auth.js';
import {
  parseDeviceInfoBlock,
  parseMerBlocks,
  splitMerErrorAndData,
  type MerParsedBlock,
} from './parser.js';
import {
  MW301R_DATA_BLOCK,
  MW301R_HTTP_CODE,
  type Mw301rDeviceInfo,
  type Mw301rTransport,
} from './types.js';

export class Mw301rClient {
  private readonly baseUrl: string;
  private readonly transport: Mw301rTransport;

  constructor(ipAddress: string, httpPort = 80, transport?: Mw301rTransport) {
    this.baseUrl = httpPort === 80 ? `http://${ipAddress}` : `http://${ipAddress}:${httpPort}`;
    if (!transport) {
      throw new Error('Mw301rClient requires an explicit Mw301rTransport in runtime-agnostic shared code.');
    }
    this.transport = transport;
  }

  private get defaultHeaders(): Record<string, string> {
    return {
      'Content-Type': 'text/plain;charset=UTF-8',
      Referer: `${this.baseUrl}/`,
    };
  }

  async readPublicDeviceInfo(): Promise<Mw301rDeviceInfo | null> {
    try {
      const res = await this.transport.post(
        `${this.baseUrl}/?code=${MW301R_HTTP_CODE.READ}&asyn=0`,
        `${MW301R_DATA_BLOCK.DEVICE}|1,0,0`,
        this.defaultHeaders
      );
      if (res.status !== 200) return null;
      const { errorCode, data } = splitMerErrorAndData(res.text);
      if (errorCode !== 0) return null;
      const blocks = parseMerBlocks(data);
      return parseDeviceInfoBlock(blocks.get(MW301R_DATA_BLOCK.DEVICE));
    } catch {
      return null;
    }
  }

  async withAuthenticatedSession<T>(
    password: string,
    operation: (sessionId: string) => Promise<T>
  ): Promise<T> {
    const sessionId = await authenticateMw301rSession(this.transport, this.baseUrl, password);
    try {
      return await operation(sessionId);
    } finally {
      await logoutMw301rSession(this.transport, this.baseUrl, sessionId);
    }
  }

  async readBlocks(
    sessionId: string,
    blockIds: number[]
  ): Promise<Map<number, MerParsedBlock>> {
    const body = blockIds.map((id) => `${id}|1,0,0`).join('#');
    const url = `${this.baseUrl}/?code=${MW301R_HTTP_CODE.READ}&asyn=1&id=${encodeURIComponent(sessionId)}`;
    const res = await this.transport.post(url, body, this.defaultHeaders);

    if (res.status !== 200) {
      throw new Error(`MW301R readBlocks failed with HTTP ${res.status}`);
    }

    const { errorCode, data } = splitMerErrorAndData(res.text);
    if (errorCode !== 0) {
      throw new Error(`MW301R readBlocks returned error code ${errorCode ?? 'unknown'}`);
    }

    return parseMerBlocks(data);
  }

  async instruct(sessionId: string, command: string): Promise<void> {
    const url = `${this.baseUrl}/?code=${MW301R_HTTP_CODE.INSTRUCT}&asyn=0&id=${encodeURIComponent(sessionId)}`;
    const res = await this.transport.post(url, command, this.defaultHeaders);

    if (res.status !== 200) {
      throw new Error(`MW301R instruct failed with HTTP ${res.status}`);
    }

    const { errorCode } = splitMerErrorAndData(res.text);
    if (errorCode !== 0) {
      throw new Error(`MW301R instruct returned error code ${errorCode ?? 'unknown'}`);
    }
  }
}

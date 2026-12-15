import {
  Mw301rClient as SharedMw301rClient,
  type Mw301rTransport,
} from '@netwatch/shared';

export class FetchMw301rTransport implements Mw301rTransport {
  constructor(private readonly timeoutMs = 4000) {}

  async post(
    url: string,
    body: string,
    headers: Record<string, string>
  ): Promise<{ status: number; text: string }> {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    return {
      status: res.status,
      text: await res.text(),
    };
  }
}

export class Mw301rClient extends SharedMw301rClient {
  constructor(ipAddress: string, httpPort = 80, transport?: Mw301rTransport) {
    super(ipAddress, httpPort, transport ?? new FetchMw301rTransport());
  }
}

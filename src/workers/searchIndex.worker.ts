import { LocalItemSearchIndex, type SearchableItemDoc } from '../lib/localSearchIndex';

const index = new LocalItemSearchIndex();

self.onmessage = (evt: MessageEvent<{
  type: 'INDEX' | 'SEARCH';
  reqId?: number;
  items?: SearchableItemDoc[];
  query?: string;
  limit?: number;
}>) => {
  const msg = evt.data;
  if (!msg) return;
  if (msg.type === 'INDEX' && Array.isArray(msg.items)) {
    index.addAll(msg.items);
    self.postMessage({ type: 'INDEXED', count: index.size() });
  } else if (msg.type === 'SEARCH') {
    const hits = index.search(msg.query ?? '', msg.limit ?? 50);
    self.postMessage({ type: 'RESULTS', reqId: msg.reqId, hits });
  }
};

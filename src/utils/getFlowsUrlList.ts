export type FlowUrlItem = [url: string, name: string, noFlow?: boolean, hideExpire?: boolean, showRemaining?: boolean];

const getFlowArguments = (raw: string) => {
  if (typeof raw !== 'string' || !raw.includes('#')) return;
  const firstLine = raw.split(/[\r\n]+/).find(line => line.trim())?.trim();
  const fragment = firstLine?.split('#', 2)[1];
  if (!fragment) return;
  try {
    return JSON.parse(decodeURIComponent(fragment));
  } catch {
    // Legacy key=value arguments can contain an unescaped percent sign.
    const args = Object.create(null);
    for (const pair of fragment.split('&')) {
      const [key, value] = pair.split('=', 2);
      try {
        args[key] = value ? decodeURIComponent(value) : true;
      } catch {
        args[key] = value;
      }
    }
    return args;
  }
};

export const getFlowKey = (sub?: Sub, seen?: Set<string>): string | undefined => {
  if (!sub || sub.noFlow) return;
  const localOnly = sub.source === 'local' && !['localFirst', 'remoteFirst'].includes(sub.mergeSources);
  if (sub.url && !localOnly && !seen?.has(sub.url)) return sub.url;
  return sub.subUserinfo ? sub.name : undefined;
};

export const getFlowsUrlList = (subs: Sub[]): FlowUrlItem[] => {
  const items: FlowUrlItem[] = [];
  const seen = new Set<string>();
  for (const sub of subs) {
    const key = getFlowKey(sub, seen);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const args = getFlowArguments(key);
    items.push([key, sub.name, args?.noFlow, args?.hideExpire, args?.showRemaining]);
  }
  return items;
};

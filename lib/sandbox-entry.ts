// A successful, explicitly labeled login can start setup once. A URL, prefetch,
// refresh or another account cannot initiate a write.
let pendingAgent: string | null = null;

export function requestSandboxSetup(agentId: string) {
  pendingAgent = agentId;
}

export function consumeSandboxSetup(agentId: string) {
  const requested = pendingAgent === agentId;
  pendingAgent = null;
  return requested;
}

// Only static internal destinations may survive sign-in. Only the explicit
// sandbox setup form is allowed to request provisioning.
const destinations = {
  'next=sandbox': '/sandbox',
  'next=test-card': '/sandbox#test-card',
  'next=go-live': '/sandbox#go-live',
  'next=sandbox-docs': '/docs?tab=sandbox',
} as const;

export function sandboxDestination(query: string) {
  return Object.hasOwn(destinations, query) ? destinations[query as keyof typeof destinations] : null;
}

export function sandboxSignIn(hash: string) {
  if (hash === '#test-card') return '/login?next=test-card';
  if (hash === '#go-live') return '/login?next=go-live';
  return '/login?next=sandbox';
}

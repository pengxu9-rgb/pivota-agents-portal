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

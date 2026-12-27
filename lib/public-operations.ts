// Read the same public document served to agents. Never follow URLs or execute operations in it.
export type Operation = { method: string; path: string; summary: string; parameters: string[]; responses: string[]; body: boolean };

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function operationsFrom(spec: unknown): Operation[] {
  if (!object(spec) || !object(spec.paths)) return [];
  const results: Operation[] = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    if (!path.startsWith('/') || !object(item)) continue;
    for (const [method, op] of Object.entries(item)) {
      if (!/^(get|put|post|patch|delete|options|head|trace)$/.test(method) || !object(op)) continue;
      const parameters = [item.parameters, op.parameters].flatMap(list =>
        Array.isArray(list) ? list.filter(object).flatMap(p =>
          typeof p.name === 'string' && typeof p.in === 'string'
            ? [p.name + ' (' + p.in + (p.required ? ', required' : '') + ')'] : []) : []);
      results.push({
        method: method.toUpperCase(), path,
        summary: typeof op.summary === 'string' ? op.summary : '',
        parameters, responses: object(op.responses) ? Object.keys(op.responses) : [],
        body: object(op.requestBody),
      });
    }
  }
  return results;
}

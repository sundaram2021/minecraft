// Mirror the game tools locally for the original inspector and expose them to
// native clients without overriding a browser-owned ModelContext.
function validate(value, schema = {}, name = 'input') {
  const { type, items, minimum, maximum } = schema;
  if (type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw Error('Expected object for ' + name);
    const { properties = {}, required = [] } = schema;
    for (const key of required) if (!Object.hasOwn(value, key)) throw Error('Missing ' + key);
    for (const key in value) {
      if (!Object.hasOwn(value, key)) continue;
      const v = value[key];
      if (Object.hasOwn(properties, key)) validate(v, properties[key], key);
      else if (['x', 'y', 'z', 'dx', 'dy', 'dz'].includes(key)) validate(v, { type: 'number' }, key);
    }
  } else if (type === 'array') {
    if (!Array.isArray(value) || value.length > 16384) throw Error('Invalid array size');
    for (const v of value) validate(v, items);
  } else if (type === 'integer' || type === 'number') {
    if (
      !Number.isFinite(value) ||
      Math.abs(value) > 1e6 ||
      (type === 'integer' && !Number.isInteger(value)) ||
      value < minimum ||
      value > maximum
    )
      throw Error('Invalid ' + name);
  } else if (type && typeof value !== type) throw Error('Invalid ' + name);
  if (schema.enum && !schema.enum.includes(value)) throw Error('Unsupported ' + name);
}

export function setupWebMCP() {
  const abort = new AbortController();
  const native = document.modelContext ?? navigator.modelContext;
  const tools = new Map(),
    history = [];
  const context = new EventTarget();
  const installed = [];
  const registerTool = async (definition) => {
    if (abort.signal.aborted) return;
    const tool = {
      ...definition,
      async execute(input = {}, options = {}) {
        try {
          if (abort.signal.aborted || options.signal?.aborted) throw Error('Cancelled');
          const args = typeof input === 'string' ? JSON.parse(input) : input;
          validate(args, definition.inputSchema);
          const result = await definition.execute(args, { signal: options.signal || abort.signal });
          history.unshift({
            toolName: definition.name,
            timestamp: Date.now(),
            status: result.success === false ? 'failed' : 'success',
          });
          if (history.length > 50) history.pop();
          return structuredClone(result);
        } catch (error) {
          return { success: false, message: error.message };
        }
      },
    };
    tools.set(tool.name, tool);
    if (native?.registerTool) {
      try {
        await native.registerTool(tool, { signal: abort.signal });
      } catch (err) {
        console.warn('Native WebMCP registration failed', tool.name, err);
        context.nativeErrors++;
      }
    }
    context.dispatchEvent(new Event('toolchange'));
  };
  const getTools = async () => [...tools.values()];
  const executeTool = async (name, args = {}, options = {}) => {
    const tool = tools.get(typeof name === 'string' ? name : name.name);
    if (!tool) throw Error('Unknown game tool');
    const result = await tool.execute(args, options);
    return { ...result, content: [{ type: 'text', text: JSON.stringify(result) }] };
  };
  Object.assign(context, {
    registerTool,
    getTools,
    executeTool,
    nativeErrors: 0,
    getTool: (name) => tools.get(name),
    unregisterTool: (name) => {
      tools.delete(name);
      context.dispatchEvent(new Event('toolchange'));
    },
    getExecutionHistory: () => [...history],
    dispose() {
      abort.abort();
      tools.clear();
      for (const [object, name, value] of installed) if (object[name] === value) delete object[name];
    },
  });
  function expose(object, name, value) {
    if (object[name]) return;
    try {
      Object.defineProperty(object, name, { value, configurable: true });
      installed.push([object, name, value]);
    } catch {
      /* A browser may reserve this property. */
    }
  }
  const bridge = {
    modelContext: context,
    isWebMCP: true,
    version: '2.0.0',
    getTools,
    executeTool,
    callTool: executeTool,
    getExecutionHistory: context.getExecutionHistory,
  };
  for (const obj of [window, navigator, document]) expose(obj, 'modelContext', native ?? context);
  for (const key of ['webmcp', 'minecraftWebMCP']) expose(window, key, bridge);
  const list = () =>
    [...tools.values()].map(({ name, title, description, inputSchema, annotations }) => ({
      name,
      title,
      description,
      inputSchema,
      annotations,
    }));
  window.addEventListener(
    'message',
    async ({ origin, source, data }) => {
      if (origin !== window.location.origin || !source || !data || typeof data !== 'object') return;
      const reply = (message) => source.postMessage(message, origin);
      const { id, requestId } = data;
      if (data.jsonrpc === '2.0' && data.method) {
        try {
          if (data.method === 'tools/list') reply({ jsonrpc: '2.0', id, result: { tools: list() } });
          if (data.method === 'tools/call') {
            const result = await executeTool(data.params.name, data.params.arguments);
            reply({
              jsonrpc: '2.0',
              id,
              result: { content: result.content, isError: result.success === false },
            });
          }
        } catch (e) {
          reply({ jsonrpc: '2.0', id, error: { code: -32602, message: e.message } });
        }
      } else if (data.type === 'webmcp:getTools')
        reply({ type: 'webmcp:toolsResponse', requestId, tools: list() });
      else if (data.type === 'webmcp:executeTool') {
        try {
          const result = await executeTool(data.tool, data.args);
          reply({ type: 'webmcp:executeResult', requestId, success: result.success !== false, result });
        } catch (e) {
          reply({ type: 'webmcp:executeResult', requestId, success: false, error: e.message });
        }
      }
    },
    { signal: abort.signal },
  );
  return context;
}

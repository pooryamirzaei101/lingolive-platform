const ts = require('typescript');
const vm = require('node:vm');
const fs = require('node:fs');
const assert = require('node:assert/strict');

function loadLangbly(fetchImpl) {
  const module = { exports: {} };
  const source = ts.transpileModule(
    fs.readFileSync('lib/configurable-providers.ts', 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  vm.runInNewContext(source, {
    module,
    exports: module.exports,
    require(name) {
      if (name === 'node:dns/promises') return { lookup: async () => [{ address: '8.8.8.8', family: 4 }] };
      if (name === '@/lib/transcript-import') return { validateSegments: (rows) => rows };
      return require(name);
    },
    fetch: fetchImpl,
    AbortSignal,
    Blob,
    FormData,
    Headers,
    Request,
    Response,
    TextDecoder,
    Uint8Array,
    URL,
  });
  return module.exports;
}

(async () => {
  const calls = [];
  const api = loadLangbly(async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, headers: new Headers(init.headers), body });
    return Response.json({
      data: { translations: body.q.map((text) => ({ translatedText: `tr:${text}` })) },
    });
  });
  const texts = Array.from({ length: 105 }, (_, index) => `English sentence ${index + 1}`);
  const output = await api.configurableTranslation(
    texts,
    'tr',
    {
      endpoint: 'https://global-api.langbly.com',
      model: '',
      key: 'test-key',
      authHeader: 'Authorization',
    },
    'langbly',
  );
  assert.equal(calls.length, 3);
  assert.ok(calls.every((call) => String(call.url) === 'https://api.langbly.com/language/translate/v2'));
  assert.ok(calls.every((call) => call.headers.get('x-api-key') === 'test-key'));
  assert.ok(calls.every((call) => call.body.q.length <= 50));
  assert.ok(calls.every((call) => /sentence boundaries/i.test(call.body.instructions)));
  assert.equal(output.length, texts.length);
  assert.equal(output[0], 'tr:English sentence 1');
  assert.equal(output[104], 'tr:English sentence 105');

  const incomplete = loadLangbly(async () => Response.json({ data: { translations: [] } }));
  await assert.rejects(
    () => incomplete.configurableTranslation(
      ['one', 'two'],
      'tr',
      { endpoint: 'https://api.langbly.com', model: '', key: 'test-key', authHeader: 'x-api-key' },
      'langbly',
    ),
    /returned 0 of 2 translations.*No incomplete result was saved/,
  );
  console.log('PASS: canonical Langbly endpoint, X-API-Key auth, 105-sentence batching, ordered results, quality instructions, and safe incomplete-result rejection.');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
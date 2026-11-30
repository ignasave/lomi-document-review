import { expect, it, vi } from 'vitest';
import { extractWithOpenAI, parseRecordedResponse } from '../src/openai.ts';
import { validateEvidence } from '../src/validate-evidence.ts';

const candidate = {
  fieldKey: 'invoice_number',
  value: 'INV-01',
  page: 1,
  quote: 'INV-01',
  reason: null,
};
const body = {
  status: 'completed',
  object: 'response',
  output: [
    {
      id: 'msg1',
      type: 'message',
      role: 'assistant',
      status: 'completed',
      content: [
        {
          type: 'output_text',
          text: JSON.stringify({ fields: [candidate] }),
          annotations: [],
        },
      ],
    },
  ],
  usage: { input_tokens: 4, output_tokens: 3 },
};

function responseWithField(field: {
  fieldKey: string;
  value: string | number;
  page: number;
  quote: string;
}) {
  return {
    ...body,
    output: [
      {
        ...body.output[0],
        content: [
          {
            type: 'output_text',
            text: JSON.stringify({ fields: [field] }),
            annotations: [],
          },
        ],
      },
    ],
  };
}

it.each([
  ['1985', '$1,985 per month', 198500],
  ['0.29', '$0.29', 29],
  ['-0.00', 'Total due: $0', 0],
  ['-12.3', '-$12.30', -1230],
  ['90071992547409.90', '$90,071,992,547,409.90', Number.MAX_SAFE_INTEGER - 1],
  ['-90071992547409.91', '($90,071,992,547,409.91)', Number.MIN_SAFE_INTEGER],
  ['12.99', '$19.99', null],
  ['12.345', '$12.345', null],
  ['$12.34', '$12.34', null],
  ['90071992547409.92', '$90,071,992,547,409.92', null],
] as const)(
  'decodes a money string %s and checks the PDF evidence',
  (value, quote, expected) => {
    const field = { ...candidate, fieldKey: 'total_amount', value, quote };
    const fields = parseRecordedResponse('invoice', responseWithField(field));
    expect(fields[0].value).not.toBeNull();
    const verified = validateEvidence('invoice', [quote], fields);
    expect(verified.find((f) => f.fieldKey === field.fieldKey)?.value).toBe(
      expected,
    );
  },
);
it('retains the integer cents from a legacy capture', () => {
  const field = {
    ...candidate,
    fieldKey: 'total_amount',
    value: 29,
    quote: '$0.29',
  };
  expect(
    parseRecordedResponse(
      'invoice',
      responseWithField(field),
      'document-fields-v1',
    ),
  ).toEqual([field]);
});
it('uses the pinned snapshot and keeps document text in data, in a single SDK request', async () => {
  const fetchImpl = vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const onRequest = vi.fn();
  const result = await extractWithOpenAI('invoice', ['INV-01'], {
    apiKey: 'test',
    fetch: fetchImpl,
    onRequest,
  });
  expect(result.fields).toEqual([candidate]);
  expect(result.response).toEqual(body);
  expect(result.usage?.input_tokens).toBe(4);
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  const request = onRequest.mock.calls[0][0];
  expect(request.model).toBe('gpt-5.4-mini-2026-03-17');
  expect(request.instructions).not.toContain('INV-01');
  expect(request.input).toContain('INV-01');
  expect(request.tools).toBeUndefined();
});
it('rejects refusal and incomplete recordings instead of manufacturing gaps', () => {
  expect(() =>
    parseRecordedResponse('invoice', { ...body, status: 'incomplete' }),
  ).toThrow();
  expect(() =>
    parseRecordedResponse('invoice', {
      ...body,
      output: [
        { type: 'message', content: [{ type: 'refusal', refusal: 'No.' }] },
      ],
    }),
  ).toThrow();
});
it.each([
  [
    { input_tokens: 9, output_tokens: 0 },
    { input_tokens: 9, output_tokens: 0 },
  ],
  [{ input_tokens: 0 }, { input_tokens: 0 }],
  [undefined, null],
] as const)(
  'audits reported usage when the SDK rejects malformed model output',
  async (usage, expected) => {
    const raw = {
      ...body,
      usage,
      output: [
        {
          ...body.output[0],
          content: [
            { type: 'output_text', text: 'invalid JSON', annotations: [] },
          ],
        },
      ],
    };
    await expect(
      extractWithOpenAI('invoice', ['INV-01'], {
        apiKey: 'local',
        fetch: async () => Response.json(raw),
      }),
    ).rejects.toMatchObject({
      code: 'MODEL_OUTPUT_INVALID',
      audit: { usage: expected },
    });
  },
);
it('records temporary provider errors without retrying within the SDK', async () => {
  const fetchImpl = vi.fn(
    async () =>
      new Response('{"error":{"message":"busy"}}', {
        status: 429,
        headers: { 'retry-after': '17', 'Content-Type': 'application/json' },
      }),
  );
  await expect(
    extractWithOpenAI('invoice', ['x'], { apiKey: 'test', fetch: fetchImpl }),
  ).rejects.toMatchObject({
    transient: true,
    retryAfterMs: 17000,
    audit: { response: { error: { message: 'busy' } } },
  });
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

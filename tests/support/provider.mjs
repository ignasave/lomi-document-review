// Test transport for the four public PDFs. This service is only enabled by the test Compose override.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';

const oracle = JSON.parse(
  readFileSync(new URL('../evaluation/expected.json', import.meta.url), 'utf8'),
);
const quotes = {
  invoice_number: 'Invoice Number: INV-2025-0847',
  issue_date: 'Issue Date: 2025-09-14',
  vendor_name: 'MERIDIAN OFFICE SUPPLIES LLC',
  tenant_name: 'Dana Okafor',
  monthly_rent: 'monthly rent of $2,350.00',
  security_deposit: 'sum of $3,525.00',
  lease_start: 'commencing on March 1, 2025',
  term_months: 'twenty-four (24)\nmonths',
  report_quarter: 'Reporting Period: Q3 2025',
  market_area: 'Market Area: Eastport-Harborview Submarket',
  vacancy_rate: 'vacancy rate declined to 4.2%',
  average_rent_1br: '$1,985 per month',
  year_over_year_rent_growth: 'a year-over-year increase of 3.8%',
};
let blocked = false;
let calls = 0;
const waiting = new Set();
const server = createServer(async (req, res) => {
  const reply = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.method === 'GET' && req.url === '/control')
    return reply(200, { calls, waiting: waiting.size });
  if (req.method === 'POST' && req.url === '/control/pause') {
    blocked = true;
    return reply(200, { blocked });
  }
  if (req.method === 'POST' && req.url === '/control/resume') {
    blocked = false;
    for (const resume of waiting) resume();
    return reply(200, { blocked });
  }
  if (req.method !== 'POST' || req.url !== '/v1/responses')
    return reply(404, { error: { message: 'Unknown test endpoint' } });
  try {
    let body = '';
    for await (const part of req) body += part;
    const request = JSON.parse(body);
    const { pages, documentType, expectedFields } = JSON.parse(request.input);
    const text = pages.map((p) => p.text).join('\n');
    const revised = text.includes('INVOICE (REVISED)');
    const id = {
      invoice: 'doc-invoice-001',
      lease: 'doc-lease-001',
      market_report: 'doc-report-001',
    }[documentType];
    const expected = oracle[id + '.v' + (revised ? 2 : 1)];
    const useQuotes = {
      ...quotes,
      due_date: 'Due Date: ' + expected.due_date,
      total_amount: 'Total Due: ' + (revised ? '$6,126.45' : '$5,230.29'),
    };
    const fields = expectedFields.map(({ field: fieldKey, type }) => {
      const value = expected[fieldKey];
      return {
        fieldKey,
        value:
          type === 'money' && value !== null ? (value / 100).toFixed(2) : value,
        page: value === null ? null : 1,
        quote: value === null ? null : useQuotes[fieldKey],
        reason: value === null ? 'No household income is provided.' : null,
      };
    });
    calls++;
    if (blocked)
      await new Promise((resolve) => {
        const resume = () => {
          waiting.delete(resume);
          resolve();
        };
        waiting.add(resume);
        res.once('close', resume);
      });
    if (res.destroyed) return;
    reply(200, {
      id: 'resp_' + randomUUID(),
      object: 'response',
      status: 'completed',
      created_at: Math.floor(Date.now() / 1000),
      model: request.model,
      output: [
        {
          id: 'msg_' + randomUUID(),
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({ fields }),
              annotations: [],
            },
          ],
        },
      ],
      usage: { input_tokens: 10, output_tokens: 10, total_tokens: 20 },
    });
  } catch (err) {
    reply(400, { error: { message: err.message } });
  }
});
server.listen(4010, '0.0.0.0');

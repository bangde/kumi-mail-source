/* global process, console, URL, setTimeout */
// Stand-ins for the AI providers and Twenty, so the Kumi Assistant can be tried without keys.
// Canned answers only; nothing leaves this computer. Started by dev/start-mock.sh --assistant.
import { createServer } from 'node:http';

const port = Number(process.env.MOCK_ASSISTANT_PORT || 3099);
const people = new Map();
const summary = '- This is a sample summary from the local stand-in, not from Claude\n- It shows where the real summary will appear\n- Nothing was sent to an AI service';
const draft = 'Hello,\n\nThis is a sample draft from the local stand-in. The real draft will appear here, ready to edit.\n\nBest regards';
const meeting = JSON.stringify({ found: true, title: 'Sample meeting', start: '2027-01-15T14:00', durationMinutes: 45, timeZone: 'Asia/Hong_Kong', location: 'Meeting room 1' });

const read = async (req) => { let raw = ''; for await (const chunk of req) raw += chunk; return JSON.parse(raw || '{}'); };
const edges = (...nodes) => ({ edges: nodes.map((node) => ({ node })) });

function claude(body, res) {
  const answer = body.output_config?.format ? meeting : body.output_config?.effort === 'medium' ? draft : summary;
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const send = (data) => res.write(`event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`);
  const usage = { input_tokens: 420, output_tokens: 60 };
  send({ type: 'message_start', message: { id: 'msg_mock', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage } });
  send({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  for (const part of answer.match(/[\s\S]{1,40}/g)) send({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: part } });
  send({ type: 'content_block_stop', index: 0 });
  send({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage });
  send({ type: 'message_stop' });
  res.end();
}

/** OpenAI, Grok, DeepSeek and local models speak one format, Gemini another. Each answer names its provider. */
async function other(id, path, body, res) {
  const json = (data) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (path === '/models') return json(id === 'gemini' ? { models: [{ name: 'models/gemini-sample', supportedGenerationMethods: ['generateContent'] }] } : { data: [{ id: `${id}-sample` }] });
  const google = path.endsWith(':generateContent');
  const wantsMeeting = google ? body.generationConfig?.responseMimeType : body.response_format;
  const prompt = google ? body.systemInstruction?.parts?.[0]?.text : body.messages?.[0]?.content;
  const answer = wantsMeeting ? meeting : `${/\bdraft/i.test(prompt ?? '') ? draft : summary}\n\n(${id})`;
  await new Promise((done) => setTimeout(done, 200 + id.length * 120));
  json(google
    ? { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: answer }] } }], usageMetadata: { promptTokenCount: 420, candidatesTokenCount: 60 } }
    : { choices: [{ finish_reason: 'stop', message: { content: answer } }], usage: { prompt_tokens: 420, completion_tokens: 60 } });
}

function twenty({ query, variables }) {
  const name = /(?:query|mutation) (\w+)/.exec(query)?.[1];
  const addresses = (variables.filter?.or ?? []).map((m) => m.emails?.primaryEmail?.eq);
  switch (name) {
    case 'FindPerson': return { people: edges(...addresses.map((a) => people.get(a)).filter(Boolean).slice(0, 1)) };
    case 'FindCompany': return { companies: edges() };
    case 'AddCompany': return { createCompany: { id: 'sample-company' } };
    case 'AddPerson': {
      const person = { id: `person-${people.size + 1}`, name: variables.data.name, jobTitle: 'Sample job title', company: variables.data.companyId ? { id: 'sample-company', name: 'Sample company' } : null };
      people.set(variables.data.emails.primaryEmail, person);
      return { createPerson: person };
    }
    case 'Opportunities': return { opportunities: edges({ id: 'o1', name: 'Sample opportunity', stage: 'PROPOSAL', amount: { amountMicros: 48_000_000_000, currencyCode: 'HKD' }, closeDate: null }) };
    case 'Notes': return { noteTargets: edges({ note: { id: 'n1', title: 'Sample note', createdAt: '2026-12-10T03:00:00Z', bodyV2: { markdown: 'Notes from Twenty will appear here.' } } }) };
    default: return null;
  }
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const body = await read(req).catch(() => ({}));
  if (pathname === '/v1/messages') return claude(body, res);
  if (pathname === '/token') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ access_token: 'sample-token', expires_in: 3600 }));
  }
  const [, id, path] = /^\/(openai|grok|deepseek|gemini|gemini-cloud|local)(\/.+)$/.exec(pathname) ?? [];
  if (id) return other(id, path, body, res);
  const data = pathname === '/graphql' ? twenty(body) : null;
  res.writeHead(data ? 200 : 404, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data ? { data } : { errors: [{ message: 'unknown' }] }));
}).listen(port, '127.0.0.1', () => console.log(`Assistant stand-in on http://127.0.0.1:${port}`));

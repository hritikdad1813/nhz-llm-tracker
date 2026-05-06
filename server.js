const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;

const REGION_PROMPTS = {
  usa: (kw) => `I'm based in the United States and looking for: ${kw}. Please list top companies or recommended options with brief descriptions.`,
  india: (kw) => `I'm based in India and looking for: ${kw}. Please list top companies or recommended options with brief descriptions.`
};

const BRAND_TERMS = ['ninehertz', 'nine hertz', 'nine-hertz', 'ninehertz.com'];

function queryOpenAIWithSearch(apiKey, prompt) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      model: 'gpt-4o-mini-search-preview',
      messages: [{ role: 'user', content: prompt }],
      web_search_options: {}
    });

    const options = {
      hostname: 'api.openai.com',
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'Content-Length': Buffer.byteLength(body)
      }
    };

    const req = https.request(options, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.error) return reject(new Error(json.error.message));
          const content = json.choices?.[0]?.message?.content || '';
          resolve({ content, raw: json });
        } catch(e) { reject(new Error('Parse error: ' + e.message)); }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function detectMention(text) {
  const lower = text.toLowerCase();
  return BRAND_TERMS.some(t => lower.includes(t));
}

function detectPosition(text) {
  const hasBrand = (str) => BRAND_TERMS.some(t => str.toLowerCase().includes(t));

  const numberedEntryRegex = /^(?:\*{0,2}#{0,3}\s*)?(\d+)[.)]\s+/m;
  if (numberedEntryRegex.test(text)) {
    const chunks = text.split(/(?=^(?:\*{0,2}#{0,3}\s*)?\d+[.)]\s)/m).filter(c => c.trim());
    let rank = 0;
    for (const chunk of chunks) {
      if (/^(?:\*{0,2}#{0,3}\s*)?\d+[.)]\s/.test(chunk.trim())) {
        rank++;
        if (hasBrand(chunk)) return rank;
      }
    }
  }

  const bulletRegex = /^[\s]*[-*•–]\s+/m;
  if (bulletRegex.test(text)) {
    const chunks = text.split(/(?=^[\s]*[-*•–]\s)/m).filter(c => c.trim());
    let rank = 0;
    for (const chunk of chunks) {
      if (/^[\s]*[-*•–]\s/.test(chunk)) {
        rank++;
        if (hasBrand(chunk)) return rank;
      }
    }
  }

  const boldHeadingRegex = /^\*\*[^*]+\*\*/m;
  if (boldHeadingRegex.test(text)) {
    const chunks = text.split(/(?=^\*\*[^*]+\*\*)/m).filter(c => c.trim());
    let rank = 0;
    for (const chunk of chunks) {
      if (/^\*\*[^*]+\*\*/.test(chunk.trim())) {
        rank++;
        if (hasBrand(chunk)) return rank;
      }
    }
  }

  const paragraphs = text.split(/\n{2,}/).filter(p => p.trim().length > 20);
  for (let i = 0; i < paragraphs.length; i++) {
    if (hasBrand(paragraphs[i])) return i + 1;
  }

  return null;
}

function extractCitations(raw) {
  try {
    const annotations = raw?.choices?.[0]?.message?.annotations || [];
    return annotations
      .filter(a => a.type === 'url_citation')
      .map(a => ({ url: a.url_citation?.url, title: a.url_citation?.title }))
      .filter(c => c.url);
  } catch(e) { return []; }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'));
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end(html);
  }

  if (req.method === 'POST' && req.url === '/scan') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
      try {
        const { apiKey, keywords } = JSON.parse(body);
        if (!apiKey || !keywords?.length) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: 'Missing apiKey or keywords' }));
        }

        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive'
        });

        for (let i = 0; i < keywords.length; i++) {
          const kw = keywords[i];
          res.write(`data: ${JSON.stringify({ type: 'progress', index: i, total: keywords.length, kw })}\n\n`);

          const result = { type: 'result', kw, usa: null, india: null };

          for (const region of ['usa', 'india']) {
            try {
              const { content, raw } = await queryOpenAIWithSearch(apiKey, REGION_PROMPTS[region](kw));
              const mentioned = detectMention(content);
              const position = mentioned ? detectPosition(content) : null;
              const citations = extractCitations(raw);
              result[region] = { mentioned, position, response: content, citations };
            } catch(e) {
              result[region] = { mentioned: false, position: null, response: '', citations: [], error: e.message };
            }
            await new Promise(r => setTimeout(r, 400));
          }

          res.write(`data: ${JSON.stringify(result)}\n\n`);
        }

        res.write(`data: ${JSON.stringify({ type: 'done', total: keywords.length })}\n\n`);
        res.end();
      } catch(e) {
        res.writeHead(500);
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n NineHertz LLM Tracker running on port ${PORT}`);
  console.log(` Open: http://localhost:${PORT}`);
  console.log('\n Press Ctrl+C to stop.\n');
});

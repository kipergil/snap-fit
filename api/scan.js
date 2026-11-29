// Vercel serverless function: sends the photo and prompt to Claude and returns its text.
// Needs the ANTHROPIC_API_KEY environment variable set in the Vercel project.
const MODEL = process.env.SNAPFIT_MODEL || 'claude-sonnet-5-5';

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(500).json({ error: 'ANTHROPIC_API_KEY is not set' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const prompt = String(body.prompt || '').slice(0, 4000);
  const image = typeof body.image === 'string' ? body.image : '';
  if (!prompt || !image) return res.status(400).json({ error: 'prompt and image are required' });
  if (image.length > 4_000_000) return res.status(413).json({ error: 'image too large' });

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2000,
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
          { type: 'text', text: prompt }
        ] }]
      })
    });
    const data = await r.json();
    if (!r.ok) return res.status(r.status === 429 ? 429 : 502).json({ error: data?.error?.message || 'upstream error' });
    const text = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ text });
  } catch (e) {
    return res.status(502).json({ error: 'request failed' });
  }
};

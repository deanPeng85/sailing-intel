const express = require('express');
const fetch = require('node-fetch');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const SEARCH_PROMPT = `Search for the latest international sailing, yacht, and regatta news from the past 7 days. Cover:
1. Major regattas and race results (America's Cup, SailGP, Volvo/Ocean Race, TP52, ILCA, offshore races)
2. Superyacht and yacht industry news from Europe (UK, France, Italy, Monaco, Netherlands, Spain)
3. Sailing news from Southeast Asia (Singapore, Thailand, Malaysia, Philippines, Vietnam, Indonesia)
4. Americas sailing news (US, Caribbean, Brazil, Bermuda)
5. New yacht launches, design, technology

Search thoroughly and return detailed summaries of everything you find. Include event names, results, key people, and locations.`;

const FORMAT_PROMPT = (news) => `Convert the following sailing news into a JSON object. Output ONLY raw JSON starting with { and ending with }. No markdown, no backticks, no explanation.

News content:
${news}

JSON format:
{
  "headlines": [
    {
      "category": "race",
      "region": "Europe",
      "title": "简洁中文标题",
      "title_en": "English headline",
      "summary": "2-3句中文摘要，包含关键事实",
      "source": "来源名称",
      "importance": 2
    }
  ],
  "highlight": "今日最重要一条（中文一句话）"
}

Rules:
- category: race OR industry OR sea OR tech
- region: Europe OR Americas OR Asia OR Global
- importance: 1=一般 2=重要 3=头条
- Convert ALL news items, aim for 10-14 items
- Output ONLY valid JSON`;

app.post('/api/fetch-news', async (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'API key not configured' });
  }

  try {
    // Step 1: Search for news
    const searchRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'web-search-2025-03-05'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4000,
        tools: [{ type: 'web_search_20250305', name: 'web_search' }],
        messages: [{ role: 'user', content: SEARCH_PROMPT }]
      })
    });

    const searchData = await searchRes.json();
    if (searchData.error) throw new Error(searchData.error.message);

    const newsText = (searchData.content || [])
      .filter(b => b.type === 'text')
      .map(b => b.text)
      .join('\n');

    if (!newsText) throw new Error('No search results');

    // Step 2: Format as JSON
    const formatRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4000,
        messages: [{ role: 'user', content: FORMAT_PROMPT(newsText) }]
      })
    });

    const formatData = await formatRes.json();
    if (formatData.error) throw new Error(formatData.error.message);

    const text = (formatData.content || []).find(b => b.type === 'text')?.text || '';
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end === -1) throw new Error('No JSON in response');

    const parsed = JSON.parse(text.slice(start, end + 1));
    res.json(parsed);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Sailing Intel running on port ${PORT}`));

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/session';

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      imageBase64?: string;
      filename?: string;
      location?: string;
    };

    const rawName = (body.filename || 'Breaking News Update')
      .replace(/\.[^/.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim();

    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey && body.imageBase64) {
      const cleanBase64 = body.imageBase64.replace(/^data:image\/\w+;base64,/, '');
      const prompt = `Look at this video frame/photo (filename hint: "${rawName}", location hint: "${
        body.location || ''
      }"). Generate engaging social media news metadata in JSON ONLY (no markdown) with keys:
- title (catchy headline, max 70 chars)
- description (2-3 sentence caption with context)
- thumbnailHeadline (short punchy 2-5 words for thumbnail)
- thumbnailSubheadline (short 1-line summary for thumbnail)
- location (city/place if visible or from hint, else "")
- tags (array of 5 short keyword strings)
- hashtags (array of 5 hashtags starting with #)`;

      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType: 'image/jpeg', data: cleanBase64 } },
                ],
              },
            ],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );

      if (geminiRes.ok) {
        const geminiData = (await geminiRes.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = geminiData.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          const parsed = JSON.parse(text);
          return NextResponse.json({ source: 'gemini', ...parsed });
        }
      }
    }

    // Smart deterministic fallback when GEMINI_API_KEY is not configured
    const cleanTitle = rawName.charAt(0).toUpperCase() + rawName.slice(1);
    const shortHeadline = cleanTitle.split(/\s+/).slice(0, 5).join(' ');
    const loc = body.location?.trim() || '';

    return NextResponse.json({
      source: 'fallback',
      title: loc ? `${loc}: ${cleanTitle}` : cleanTitle,
      description: `${cleanTitle}. Watch the full report and stay updated with the latest news.${
        loc ? ` Location: ${loc}.` : ''
      }`,
      thumbnailHeadline: shortHeadline || 'BREAKING UPDATE',
      thumbnailSubheadline: cleanTitle,
      location: loc,
      tags: ['news', 'breaking', 'update', 'trending', loc || 'india'].filter(Boolean),
      hashtags: ['#BreakingNews', '#LatestUpdate', '#News', '#Trending', '#GlobalAwaaz'],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate metadata' },
      { status: 500 }
    );
  }
}

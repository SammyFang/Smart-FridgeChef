const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const MAX_TITLE_LENGTH = 160;

// In-memory cache for serverless function (will persist across warm container requests)
const youtubeCache = {};

exports.handler = async (event, context) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ detail: 'Method Not Allowed' })
    };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (err) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ detail: 'Invalid JSON payload' })
    };
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ detail: 'Recipe title is required.' })
    };
  }

  if (title.length > MAX_TITLE_LENGTH) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ detail: `Recipe title must be ${MAX_TITLE_LENGTH} characters or fewer.` })
    };
  }

  // Check in-memory cache first
  if (youtubeCache[title]) {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ videos: youtubeCache[title] })
    };
  }

  const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
  const query = `${title} recipe`;
  let videos = [];

  try {
    if (!apiKey) {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          videos: [],
          message: 'YOUTUBE_API_KEY is not configured in Netlify Environment Variables.'
        })
      };
    }

    const encodedQuery = encodeURIComponent(query);
    const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodedQuery}&type=video&maxResults=3&key=${apiKey}`;
    
    const response = await fetch(url);
    if (!response.ok) {
      console.warn(`YouTube API returned status ${response.status}.`);
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ videos: [], message: 'Video helper is unavailable right now.' })
      };
    }

    const resData = await response.json();
    for (let item of resData.items || []) {
      const videoId = item.id?.videoId;
      const snippet = item.snippet || {};
      const videoTitle = snippet.title;
      const channelName = snippet.channelTitle;
      if (videoId && videoTitle) {
        videos.push({
          videoId,
          title: videoTitle,
          channelName
        });
      }
    }

    youtubeCache[title] = videos;
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        videos,
        message: videos.length ? undefined : 'No related videos were found.'
      })
    };

  } catch (err) {
    console.error('Error fetching YouTube videos:', err.message || err);
    
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ videos: [], message: 'Video helper is unavailable right now.' })
    };
  }
};

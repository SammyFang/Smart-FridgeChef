const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const MAX_PROMPT_LENGTH = 2000;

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

  const apiKey = (process.env.IMAGE_GENERATION_API_KEY || '').trim();
  if (!apiKey) {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        imageBase64: 'fallback',
        message: 'IMAGE_GENERATION_API_KEY is not configured in Netlify Environment Variables.'
      })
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

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ detail: 'Prompt is required for image generation.' })
    };
  }

  if (prompt.length > MAX_PROMPT_LENGTH) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ detail: `Image prompt is too long. Please keep it under ${MAX_PROMPT_LENGTH} characters.` })
    };
  }

  const model = 'imagen-4.0-generate-001';

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt }],
          parameters: {
            sampleCount: 1,
            outputMimeType: 'image/jpeg',
            aspectRatio: '1:1'
          }
        })
      }
    );

    if (!response.ok) {
      console.warn(`Imagen API returned status ${response.status}.`);
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          imageBase64: 'fallback',
          message: `Imagen API returned status ${response.status}`
        })
      };
    }

    const data = await response.json();
    const base64Image = data.predictions?.[0]?.bytesBase64Encoded;

    if (!base64Image) {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          imageBase64: 'fallback',
          message: 'No image predictions returned from Imagen API.'
        })
      };
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        imageBase64: base64Image
      })
    };

  } catch (err) {
    console.error('Error generating image:', err.message || err);
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        imageBase64: 'fallback',
        message: err.message || 'Internal Server Error during image generation'
      })
    };
  }
};

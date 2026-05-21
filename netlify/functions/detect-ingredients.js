const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const MAX_TEXT_LENGTH = 4000;
const MAX_IMAGE_BASE64_LENGTH = 14 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const INGREDIENTS_EXTRACTION_PROMPT = `You are an expert culinary assistant. Your job is to extract, normalize, and list all food ingredients mentioned in the user's text, voice transcription, or shown in the user's uploaded fridge photo.

Rules:
1. Identify all food items. If a food item is clearly identifiable, add it to the "ingredients" list.
2. If an item is blurry, partially hidden, packaged in an opaque container, or otherwise ambiguous/low-confidence but likely food or leftovers, add it to the "uncertain_ingredients" list (e.g., "unknown leftover", "unidentified sauce", "container with mystery food").
3. Normalize names to their clean, singular, or common forms (e.g. "three limp carrots" -> "carrots", "half-empty block of cheddar" -> "cheddar cheese", "limp celery" -> "celery").
4. Do not include quantities, states, or descriptive words in the final list, just the food items themselves.
5. Exclude non-food items entirely (like Tupperware, plates, fridge shelves, plastic wrap).
6. Merge duplicate items in both lists. If an item is in "ingredients", do not include it in "uncertain_ingredients".
7. Output a JSON object containing two lists of strings: "ingredients" and "uncertain_ingredients".

Respond with valid JSON only:
{
  "ingredients": ["carrots", "cheddar cheese", "celery", "eggs", "spinach"],
  "uncertain_ingredients": ["leftover container", "unidentified sauce"]
}`;

function cleanJsonResponse(text) {
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```[a-zA-Z]*\n/, "");
    if (cleaned.endsWith("```")) {
      cleaned = cleaned.substring(0, cleaned.length - 3);
    }
    cleaned = cleaned.trim();
  }
  return cleaned;
}

function sanitizeList(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map(item => String(item).trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 50);
}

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

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({
        detail: 'Gemini API Key is not configured. Please add GEMINI_API_KEY in your Netlify Environment Variables.'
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

  let contents = [];

  if (typeof body.text === 'string' && body.text.trim()) {
    const textInput = body.text.trim();
    if (textInput.length > MAX_TEXT_LENGTH) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ detail: `Input text is too long. Please keep it under ${MAX_TEXT_LENGTH} characters.` })
      };
    }
    contents = [{
      parts: [{
        text: `${INGREDIENTS_EXTRACTION_PROMPT}\n\nUser input: ${textInput}`
      }]
    }];
  } else if (typeof body.image === 'string' && body.image.trim()) {
    const base64Data = body.image.replace(/\s/g, '');
    const mimeType = String(body.mimeType || 'image/jpeg').toLowerCase();
    
    if (!ALLOWED_IMAGE_TYPES.has(mimeType)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ detail: 'Image must be a JPG, PNG, or WEBP file.' })
      };
    }

    if (base64Data.length > MAX_IMAGE_BASE64_LENGTH) {
      return {
        statusCode: 413,
        headers,
        body: JSON.stringify({ detail: 'Uploaded image is too large.' })
      };
    }

    if (!/^[A-Za-z0-9+/=]+$/.test(base64Data)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ detail: 'Uploaded image payload is invalid.' })
      };
    }

    contents = [{
      parts: [
        {
          inlineData: {
            mimeType: mimeType,
            data: base64Data
          }
        },
        {
          text: INGREDIENTS_EXTRACTION_PROMPT
        }
      ]
    }];
  } else {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ detail: 'Either a non-empty text value or image payload must be provided.' })
    };
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents,
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1
          }
        })
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      let errorJson = {};
      try { errorJson = JSON.parse(errorText); } catch(e) {}
      const errMsg = errorJson?.error?.message || `Gemini API returned status ${response.status}`;
      return {
        statusCode: response.status,
        headers,
        body: JSON.stringify({ detail: errMsg })
      };
    }

    const data = await response.json();
    const textOutput = data.candidates?.[0]?.content?.parts?.[0]?.text;
    
    if (!textOutput) {
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({ detail: 'Failed to retrieve classification from Gemini.' })
      };
    }

    const cleanedText = cleanJsonResponse(textOutput);
    const parsedData = JSON.parse(cleanedText);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        ingredients: sanitizeList(parsedData.ingredients),
        uncertain_ingredients: sanitizeList(parsedData.uncertain_ingredients)
      })
    };

  } catch (err) {
    console.error('Error in detect-ingredients function:', err.message || err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ detail: err.message || 'Internal Server Error' })
    };
  }
};

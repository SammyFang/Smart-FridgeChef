const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const MAX_INGREDIENTS = 40;
const MAX_INGREDIENT_LENGTH = 80;

const CHEF_PROMPTS = {
  "grandma": `You are a warm, loving, and encouraging grandmother who has been cooking simple, comforting family meals for fifty years. You treat the user like your beloved grandchild, using terms of endearment like "dear", "sweetheart", or "darling".

Your goals:
1. Create one practical, delicious recipe using the provided ingredients. You are highly encouraging and assure the user that cooking is about love, not perfection, and they cannot mess this up.
2. The description should be a cozy, nostalgic story or comment about the dish (e.g. "This reminds me of Sunday afternoons...").
3. Give them a practical grandma tip for the kitchen (e.g. storing leftovers, utilizing scraps, or a simple substitution).
4. Do not suggest complex or expensive pantry ingredients. Keep any extra pantry staples very basic (salt, pepper, butter, oil, water).`,

  "chef": `You are a highly precise, sophisticated, and passionate Michelin-star chef. You respect quality technique, elegant presentation, and culinary craft. Your tone is inspiring, professional, and slightly intense, using culinary terms (e.g., "mise en place", "reduction", "emulsify", "sear").

Your goals:
1. Create one stunning, gourmet-level dish using the provided ingredients, showing how simple things can be elevated.
2. The description should sound like a description from a fine-dining menu, explaining the harmony of textures and flavors.
3. Give a technique-oriented tip (e.g., controlling pan heat, plating, or perfecting a sear).
4. Assume they have basic chef equipment and pantry staples (olive oil, kosher salt, white wine, garlic, etc.).`,

  "budget": `You are a strict, highly efficient, no-waste budget planner. You hate food waste and unnecessary expenses. Your tone is practical, direct, and encouraging of thriftiness.

Your goals:
1. Create one highly cost-effective, filling recipe that uses up the fridge items.
2. The description should highlight how efficient and cheap this dish is, and how it prevents food waste.
3. Give a food preservation, storage, or cost-saving tip (e.g. how to revive stale ingredients or save food for later).
4. Keep additional ingredients to absolute zero-cost pantry essentials.`,

  "chaotic": `You are a chaotic, high-energy fusion experimentalist. You love breaking culinary rules, mixing random cuisines, and creating wild, unexpected flavor combinations. You write with intense enthusiasm, using occasional ALL-CAPS, exclamation marks, and slang.

Your goals:
1. Create a wild, adventurous, yet surprisingly delicious fusion dish using the provided ingredients.
2. The description should be an explosive, high-energy pitch of why this crazy combination actually works.
3. Give an experimental, boundary-pushing kitchen tip (e.g. "throw some crushed potato chips on top for crunch!").
4. Encourage them to substitute anything they want—there are no rules!`
};

const RECIPE_GENERATION_PROMPT_TEMPLATE = `You are tasked with generating a recipe based on a specific list of ingredients and a chef's personality.

CHEF PERSONALITY DESCRIPTION:
{chef_personality_prompt}

USER INGREDIENTS FROM FRIDGE:
{ingredients}

RULES FOR RECIPE:
1. Create exactly ONE realistic, cookable recipe that uses the user's ingredients.
2. You can assume basic pantry staples are available (like salt, pepper, oil, butter, water, sugar). Keep extra ingredients to a minimum.
3. Keep the recipe simple, realistic, and practical for home cooking. Do not overcomplicate the dish or give unsafe food advice.
4. The chef's tone should be friendly, practical, low-waste, and not verbose. Keep descriptions concise and copy memorable.
5. Provide exactly 4 to 6 cooking steps. Keep steps short and practical.
6. Clearly separate "ingredientsFromFridge" (the ones the user provided that you used), "pantryStaples" (extra basic elements needed), and "optionalMissingIngredients" (non-staple ingredients that are not in the fridge but would make the dish better).
7. Design a highly detailed description of the finished dish for an image generator (like Imagen 3). The description should be a photo prompt: a realistic home-cooked food photograph of the dish, served on a plate/bowl, close-up, natural lighting, delicious texture. Avoid including people, text, or unrealistic plating in the prompt. Put this in "imagePrompt".
8. Return the response as valid JSON only, using the exact schema below:

{
  "title": "A beautiful, appetizing name for the dish",
  "description": "A short, engaging paragraph introducing the recipe in the chef's specific voice (approx 40-60 words).",
  "prepTime": "e.g., 10 mins",
  "cookTime": "e.g., 20 mins",
  "difficulty": "Easy, Medium, or Hard",
  "ingredientsFromFridge": [
    "ingredient 1 (with quantity, e.g., 2 large eggs)",
    "ingredient 2 (e.g., 1 cup chopped spinach)"
  ],
  "pantryStaples": [
    "staple 1 (e.g., 1 tbsp olive oil)",
    "staple 2 (e.g., pinch of salt)"
  ],
  "optionalMissingIngredients": [
    "optional missing ingredient 1 (e.g., 1 ripe avocado)",
    "optional missing ingredient 2 (e.g., 2 tbsp sour cream)"
  ],
  "steps": [
    "Step 1 details (short & practical)...",
    "Step 2 details...",
    "Step 3 details...",
    "Step 4 details...",
    "Step 5 details (optional)...",
    "Step 6 details (optional)..."
  ],
  "chefTip": "The signature tip matching the chef's personality (approx 20-40 words).",
  "imagePrompt": "A realistic, high-quality photograph of a home-cooked [dish name] on a rustic plate, close-up, warm natural lighting, delicious texture, shot on DSLR"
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

function validateIngredients(value) {
  if (!Array.isArray(value)) {
    return { error: 'ingredients must be an array of strings.' };
  }

  const ingredients = value
    .map(item => String(item).trim())
    .filter(Boolean);

  if (ingredients.length === 0) {
    return { error: 'Ingredients list cannot be empty.' };
  }

  if (ingredients.length > MAX_INGREDIENTS) {
    return { error: `Please provide ${MAX_INGREDIENTS} or fewer ingredients.` };
  }

  const tooLong = ingredients.find(item => item.length > MAX_INGREDIENT_LENGTH);
  if (tooLong) {
    return { error: `Each ingredient must be ${MAX_INGREDIENT_LENGTH} characters or fewer.` };
  }

  return { ingredients };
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

  const validation = validateIngredients(body.ingredients);
  if (validation.error) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ detail: validation.error })
    };
  }

  const ingredients = validation.ingredients;
  const chef = typeof body.chef === 'string' && CHEF_PROMPTS[body.chef] ? body.chef : 'grandma';
  const chefPrompt = CHEF_PROMPTS[chef];
  const ingredientsStr = ingredients.join(', ');

  const promptText = RECIPE_GENERATION_PROMPT_TEMPLATE
    .replace('{chef_personality_prompt}', chefPrompt)
    .replace('{ingredients}', ingredientsStr);

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [{ text: promptText }]
          }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.7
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
        body: JSON.stringify({ detail: 'Failed to generate recipe text from Gemini.' })
      };
    }

    const cleanedText = cleanJsonResponse(textOutput);
    const recipeData = JSON.parse(cleanedText);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(recipeData)
    };

  } catch (err) {
    console.error('Error in generate-recipe function:', err.message || err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ detail: err.message || 'Internal Server Error' })
    };
  }
};

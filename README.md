# FridgeChef Netlify Deployment

FridgeChef is configured as a static browser app served by Netlify with private API calls handled by Netlify Functions.

## Architecture

- Frontend: `frontend/`, copied to `dist/` during build
- Backend: Netlify Functions in `netlify/functions/`
- Build command: `npm run build`
- Publish directory: `dist`
- Function directory: `netlify/functions`

## Local Setup

```bash
npm install
npm run build
```

For local function testing, install the Netlify CLI and run:

```bash
netlify dev
```

Create a local `.env` file only on your machine if you use `netlify dev`. Do not commit `.env`.

## Environment Variables

Set these in Netlify under **Site configuration > Environment variables**:

```text
GEMINI_API_KEY=your_gemini_api_key
IMAGE_GENERATION_API_KEY=your_image_generation_api_key
YOUTUBE_API_KEY=your_youtube_api_key
GOOGLE_MAPS_API_KEY=your_google_maps_api_key
```

`GEMINI_API_KEY` is required for ingredient detection and recipe generation. The image, YouTube, and Google Maps features degrade gracefully when their keys are missing.

## Netlify Setup

1. Push this project to GitHub.
2. In Netlify, choose **Add new site > Import an existing project**.
3. Connect the GitHub repository.
4. Use these build settings:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Functions directory: `netlify/functions`
5. Add the environment variables listed above.
6. Deploy the site.

## API Routing

The frontend calls only Netlify Function endpoints for private API work:

- `/.netlify/functions/detect-ingredients`
- `/.netlify/functions/generate-recipe`
- `/.netlify/functions/generate-image`
- `/.netlify/functions/search-youtube`
- `/.netlify/functions/nearby-stores`

No private API key is required or read by frontend JavaScript.

## Security Notes

- Never commit `.env` files.
- Do not use `VITE_GEMINI_API_KEY`, `VITE_YOUTUBE_API_KEY`, or other frontend-exposed private keys.
- Uploaded fridge photos are resized in the browser before upload and are not stored by default.
- Netlify Functions validate request payloads and return clear messages when environment variables are missing.

## Deployment Verification

After Netlify deploys, open the public Netlify URL and verify:

1. The app loads on desktop and mobile.
2. Text ingredient detection reaches the confirmation step.
3. Recipe generation returns a recipe.
4. Dish image generation falls back cleanly if `IMAGE_GENERATION_API_KEY` is not configured.
5. YouTube search runs only after a recipe is generated.
6. Grocery store search runs only after clicking **Find nearby grocery stores** and allowing location access.

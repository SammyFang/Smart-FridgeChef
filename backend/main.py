"""Fridge Chef — FastAPI backend + Gemini AI integration."""

import base64
import json
import os
import re
import urllib.request
import urllib.parse
from typing import List

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from google import genai
from google.genai import types
from pydantic import BaseModel

from prompts import (
    INGREDIENTS_EXTRACTION_PROMPT,
    CHEF_PROMPTS,
    RECIPE_GENERATION_PROMPT_TEMPLATE,
    VALID_CHEFS,
    DEFAULT_CHEF,
)

# Load environment variables
load_dotenv(override=True)

app = FastAPI(title="Fridge Chef")

# Enable CORS for frontend interactions
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuration
TEXT_MODEL = "gemini-2.5-flash"
IMAGE_MODEL = "imagen-4.0-generate-001"


def _create_client():
    """Create a fresh Gemini client for each request.
    Raises HTTPException if credentials are not configured.
    """
    api_key = os.getenv("GEMINI_API_KEY")
    if api_key and api_key.strip():
        return genai.Client(api_key=api_key.strip())
    
    # Try Vertex AI detection if API Key is not set
    gcp_project = os.getenv("GOOGLE_CLOUD_PROJECT")
    if gcp_project and gcp_project.strip():
        return genai.Client(
            vertexai=True,
            project=gcp_project.strip(),
            location=os.getenv("GOOGLE_CLOUD_LOCATION", "us-central1"),
        )
    
    raise HTTPException(
        status_code=400,
        detail=(
            "Gemini API Key is not configured. Please create a `.env` file in the "
            "`backend/` directory and add `GEMINI_API_KEY=your_api_key`."
        ),
    )


# --- Request/Response Models ---

class TextRequest(BaseModel):
    text: str


class RecipeRequest(BaseModel):
    ingredients: List[str]
    chef: str


class YoutubeRequest(BaseModel):
    title: str
    ingredients: List[str]


class PlacesRequest(BaseModel):
    latitude: float
    longitude: float


# Simple in-memory session cache for YouTube search queries to control costs
youtube_cache = {}


# --- Helper Functions ---

def clean_json_response(text: str) -> str:
    """Helper to strip markdown code blocks and clean JSON output."""
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[1]
        if cleaned.endswith("```"):
            cleaned = cleaned[:-3]
        cleaned = cleaned.strip()
    return cleaned


def scrape_youtube(query: str) -> List[dict]:
    """Fallback scraper to retrieve 1-3 YouTube videos without an API key."""
    encoded_query = urllib.parse.quote(query)
    url = f"https://www.youtube.com/results?search_query={encoded_query}"
    req = urllib.request.Request(
        url,
        headers={
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9'
        }
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as response:
            html = response.read().decode('utf-8')
            
        match = re.search(r'ytInitialData\s*=\s*({.+?});', html)
        if not match:
            match = re.search(r'ytInitialData\s*=\s*({.+?})\s*</script>', html)
            
        if match:
            data = json.loads(match.group(1))
            videos = []
            
            def find_video_renderers(obj):
                results = []
                if isinstance(obj, dict):
                    if 'videoRenderer' in obj:
                        results.append(obj['videoRenderer'])
                    else:
                        for k, v in obj.items():
                            results.extend(find_video_renderers(v))
                elif isinstance(obj, list):
                    for item in obj:
                        results.extend(find_video_renderers(item))
                return results

            renderers = find_video_renderers(data)
            for r in renderers[:3]:
                video_id = r.get('videoId')
                title = ""
                title_runs = r.get('title', {}).get('runs', [])
                if title_runs:
                    title = title_runs[0].get('text', '')
                
                channel_name = ""
                channel_runs = r.get('ownerText', {}).get('runs', [])
                if channel_runs:
                    channel_name = channel_runs[0].get('text', '')
                
                if video_id and title:
                    videos.append({
                        "videoId": video_id,
                        "title": title,
                        "channelName": channel_name
                    })
            return videos
    except Exception as e:
        print(f"Error scraping YouTube: {e}")
    return []


# --- API Routes ---

@app.get("/api/health")
async def health():
    """Health check endpoint."""
    # Check if API Key is configured
    api_key_configured = bool(os.getenv("GEMINI_API_KEY")) or bool(os.getenv("GOOGLE_CLOUD_PROJECT"))
    return {
        "status": "active",
        "api_key_configured": api_key_configured
    }


@app.post("/api/extract-ingredients-text")
async def extract_ingredients_text(request: TextRequest):
    """Parse freeform text input into a list of normalized ingredients."""
    if not request.text.strip():
        raise HTTPException(status_code=400, detail="Input text cannot be empty.")
    
    client = _create_client()
    try:
        response = client.models.generate_content(
             model=TEXT_MODEL,
             contents=[
                 {"role": "user", "parts": [{"text": INGREDIENTS_EXTRACTION_PROMPT + "\n\nUser input: " + request.text}]}
             ],
             config=types.GenerateContentConfig(
                 temperature=0.1,
                 response_mime_type="application/json",
             )
        )
        
        data = json.loads(clean_json_response(response.text))
        return {
            "ingredients": data.get("ingredients", []),
            "uncertain_ingredients": data.get("uncertain_ingredients", [])
        }
        
    except json.JSONDecodeError:
        raise HTTPException(status_code=500, detail="Could not parse ingredients extraction response.")
    except Exception as e:
        print(f"Error in extract_ingredients_text: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/extract-ingredients-image")
async def extract_ingredients_image(file: UploadFile = File(...)):
    """Parse an uploaded image of a fridge/ingredients into a list of normalized ingredients."""
    # Read the image file bytes
    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    
    client = _create_client()
    try:
        response = client.models.generate_content(
            model=TEXT_MODEL,
            contents=[
                types.Part.from_bytes(
                    data=image_bytes,
                    mime_type=file.content_type or "image/jpeg",
                ),
                INGREDIENTS_EXTRACTION_PROMPT
            ],
            config=types.GenerateContentConfig(
                temperature=0.1,
                response_mime_type="application/json",
            )
        )
        
        data = json.loads(clean_json_response(response.text))
        return {
            "ingredients": data.get("ingredients", []),
            "uncertain_ingredients": data.get("uncertain_ingredients", [])
        }
        
    except json.JSONDecodeError:
        raise HTTPException(status_code=500, detail="Could not parse image ingredients extraction response.")
    except Exception as e:
        print(f"Error in extract_ingredients_image: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/generate-recipe")
async def generate_recipe(request: RecipeRequest):
    """Generate a recipe based on confirmed ingredients list and chosen chef personality."""
    if not request.ingredients:
        raise HTTPException(status_code=400, detail="Ingredients list cannot be empty.")
    
    chef_id = request.chef if request.chef in VALID_CHEFS else DEFAULT_CHEF
    chef_prompt = CHEF_PROMPTS[chef_id]
    
    ingredients_str = ", ".join(request.ingredients)
    
    client = _create_client()
    
    # 1. Generate recipe text JSON
    try:
        prompt_text = RECIPE_GENERATION_PROMPT_TEMPLATE.format(
            chef_personality_prompt=chef_prompt,
            ingredients=ingredients_str
        )
        
        response = client.models.generate_content(
            model=TEXT_MODEL,
            contents=prompt_text,
            config=types.GenerateContentConfig(
                temperature=0.7,
                response_mime_type="application/json",
            )
        )
        
        recipe_data = json.loads(clean_json_response(response.text))
        
    except json.JSONDecodeError:
        raise HTTPException(status_code=500, detail="Failed to generate a valid recipe structure from Gemini.")
    except Exception as e:
        print(f"Error in generate_recipe (text phase): {e}")
        raise HTTPException(status_code=500, detail=f"Gemini error: {str(e)}")

    # 2. Generate recipe image using Imagen 3
    base64_image = None
    image_prompt = recipe_data.get("imagePrompt", f"A delicious plate of {recipe_data.get('title', 'cooked meal')}")
    
    try:
        # Attempt to generate image
        image_response = client.models.generate_images(
            model=IMAGE_MODEL,
            prompt=image_prompt,
            config=types.GenerateImagesConfig(
                number_of_images=1,
                output_mime_type="image/jpeg",
                aspect_ratio="1:1"
            )
        )
        
        if image_response.generated_images:
            image_data = image_response.generated_images[0].image.image_bytes
            base64_image = base64.b64encode(image_data).decode("utf-8")
            
    except Exception as e:
        # Fall back gracefully so the recipe is still returned even if image generation fails
        print(f"Image generation failed (falling back to placeholder): {e}")
        base64_image = "fallback"

    # Add the base64 image (or fallback flag) to the recipe object
    recipe_data["imageBase64"] = base64_image
    return recipe_data


@app.post("/api/youtube-videos")
async def get_youtube_videos(request: YoutubeRequest):
    """Retrieve 1-3 relevant YouTube cooking videos for the recipe."""
    recipe_title = request.title.strip()
    if not recipe_title:
        raise HTTPException(status_code=400, detail="Recipe title is required.")
    
    # Check cache
    if recipe_title in youtube_cache:
        return {"videos": youtube_cache[recipe_title]}
    
    api_key = os.getenv("YOUTUBE_API_KEY")
    query = f"{recipe_title} recipe"
    
    try:
        if api_key and api_key.strip():
            encoded_query = urllib.parse.quote(query)
            url = (
                f"https://www.googleapis.com/youtube/v3/search"
                f"?part=snippet&q={encoded_query}&type=video&maxResults=3&key={api_key.strip()}"
            )
            
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=5) as response:
                res_data = json.loads(response.read().decode('utf-8'))
                
            videos = []
            for item in res_data.get("items", []):
                video_id = item.get("id", {}).get("videoId")
                snippet = item.get("snippet", {})
                title = snippet.get("title")
                channel_name = snippet.get("channelTitle")
                if video_id and title:
                    videos.append({
                        "videoId": video_id,
                        "title": title,
                        "channelName": channel_name
                    })
            
            if videos:
                youtube_cache[recipe_title] = videos
                return {"videos": videos}

        # Fall back to scraper
        videos = scrape_youtube(query)
        if videos:
            youtube_cache[recipe_title] = videos
            return {"videos": videos}
            
        return {"videos": [], "message": "Video helper is unavailable right now."}
        
    except Exception as e:
        print(f"Error calling YouTube API, falling back to scraper: {e}")
        videos = scrape_youtube(query)
        if videos:
            youtube_cache[recipe_title] = videos
            return {"videos": videos}
        return {"videos": [], "message": "Video helper is unavailable right now."}


@app.post("/api/places")
async def get_nearby_places(request: PlacesRequest):
    """Find nearby grocery stores based on coordinates."""
    api_key = os.getenv("GOOGLE_MAPS_API_KEY")
    if not api_key or not api_key.strip():
        return {"places": [], "message": "Places helper is unavailable right now."}
    
    try:
        url = (
            f"https://maps.googleapis.com/maps/api/place/nearbysearch/json"
            f"?location={request.latitude},{request.longitude}"
            f"&radius=2000"
            f"&type=grocery_or_supermarket"
            f"&key={api_key.strip()}"
        )
        
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=5) as response:
            res_data = json.loads(response.read().decode('utf-8'))
            
        places = []
        for item in res_data.get("results", [])[:5]:
            place_id = item.get("place_id")
            name = item.get("name")
            rating = item.get("rating", "N/A")
            
            opening_hours = item.get("opening_hours", {})
            open_now_val = opening_hours.get("open_now")
            if open_now_val is True:
                status = "Open Now"
            elif open_now_val is False:
                status = "Closed"
            else:
                status = "Status Unknown"
                
            geometry = item.get("geometry", {})
            location = geometry.get("location", {})
            dest_lat = location.get("lat")
            dest_lng = location.get("lng")
            
            directions_link = f"https://www.google.com/maps/dir/?api=1&destination={dest_lat},{dest_lng}"
            if place_id:
                directions_link += f"&destination_place_id={place_id}"
                
            places.append({
                "name": name,
                "rating": rating,
                "status": status,
                "directionsLink": directions_link
            })
            
        return {"places": places}
        
    except Exception as e:
        print(f"Error calling Google Places API: {e}")
        return {"places": [], "message": "Places helper is unavailable right now."}



# Serves static files from the frontend folder
frontend_dir = os.path.join(os.path.dirname(__file__), "..", "frontend")
if os.path.exists(frontend_dir):
    app.mount("/", StaticFiles(directory=frontend_dir, html=True), name="frontend")
else:
    print(f"Warning: Frontend directory '{frontend_dir}' not found.")

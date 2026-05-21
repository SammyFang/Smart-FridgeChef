const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};

exports.handler = async (event, context) => {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers,
      body: ''
    };
  }

  const services = {
    gemini: !!process.env.GEMINI_API_KEY,
    image_generation: !!process.env.IMAGE_GENERATION_API_KEY,
    youtube: !!process.env.YOUTUBE_API_KEY,
    google_maps: !!process.env.GOOGLE_MAPS_API_KEY
  };

  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({
      status: 'active',
      api_key_configured: services.gemini,
      services
    })
  };
};

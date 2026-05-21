const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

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

  const apiKey = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
  if (!apiKey) {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ places: [], message: 'Places helper is unavailable right now (API Key missing).' })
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

  const lat = Number(body.latitude);
  const lng = Number(body.longitude);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ detail: 'latitude and longitude are required.' })
    };
  }

  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ detail: 'latitude or longitude is out of range.' })
    };
  }

  try {
    const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&radius=2000&type=grocery_or_supermarket&key=${apiKey}`;
    
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Google Places API returned status ${response.status}`);
    }

    const data = await response.json();
    const places = [];

    for (let item of (data.results || []).slice(0, 5)) {
      const placeId = item.place_id;
      const name = item.name;
      const rating = item.rating !== undefined ? item.rating : 'N/A';
      
      let status = 'Status Unknown';
      if (item.opening_hours) {
        if (item.opening_hours.open_now === true) {
          status = 'Open Now';
        } else if (item.opening_hours.open_now === false) {
          status = 'Closed';
        }
      }

      const location = item.geometry?.location || {};
      const destLat = location.lat;
      const destLng = location.lng;
      
      let directionsLink = `https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLng}`;
      if (placeId) {
        directionsLink += `&destination_place_id=${placeId}`;
      }

      places.push({
        name: String(name || 'Nearby grocery store').slice(0, 120),
        rating,
        status,
        directionsLink
      });
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ places })
    };

  } catch (err) {
    console.error('Error in nearby-stores function:', err.message || err);
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ places: [], message: 'Places helper is unavailable right now.' })
    };
  }
};

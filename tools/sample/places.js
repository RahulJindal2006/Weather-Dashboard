// The places the sample mode knows. The coordinates, countries and November clock offsets are real;
// the climate figures are rough, and only steer the made-up weather so that it suits the place
// (no snow in Miami). mean: yearly average °C. season: how far summer and winter sit from it.
// daily: how far afternoon and night sit from the day's average. wet: share of days with rain or snow.
// air: the usual air quality level, 1 (good) to 5 (very poor).
export const PLACES = [
  { name: 'Toronto', state: 'Ontario', country: 'CA', lat: 43.6532, lon: -79.3832, offset: -5, mean: 9, season: 13, daily: 4, wet: 0.35, air: 2 },
  { name: 'Waterloo', state: 'Ontario', country: 'CA', lat: 43.4643, lon: -80.5204, offset: -5, mean: 8, season: 13, daily: 4.5, wet: 0.38, air: 1 },
  { name: 'Vancouver', state: 'British Columbia', country: 'CA', lat: 49.2827, lon: -123.1207, offset: -8, mean: 11, season: 7, daily: 3, wet: 0.6, air: 1 },
  { name: 'New York', state: 'New York', country: 'US', lat: 40.7128, lon: -74.006, offset: -5, mean: 13, season: 12, daily: 4, wet: 0.33, air: 2 },
  { name: 'Miami', state: 'Florida', country: 'US', lat: 25.7617, lon: -80.1918, offset: -5, mean: 25, season: 4, daily: 3.5, wet: 0.3, air: 1 },
  { name: 'Los Angeles', state: 'California', country: 'US', lat: 34.0522, lon: -118.2437, offset: -8, mean: 18, season: 5, daily: 6, wet: 0.08, air: 3 },
  { name: 'Mexico City', state: '', country: 'MX', lat: 19.4326, lon: -99.1332, offset: -6, mean: 17, season: 3, daily: 7, wet: 0.2, air: 3 },
  { name: 'São Paulo', state: '', country: 'BR', lat: -23.5505, lon: -46.6333, offset: -3, mean: 20, season: 3.5, daily: 5, wet: 0.45, air: 2 },
  { name: 'London', state: 'England', country: 'GB', lat: 51.5074, lon: -0.1278, offset: 0, mean: 11, season: 7, daily: 3, wet: 0.45, air: 2 },
  { name: 'Paris', state: 'Île-de-France', country: 'FR', lat: 48.8566, lon: 2.3522, offset: 1, mean: 12, season: 8, daily: 3.5, wet: 0.4, air: 2 },
  { name: 'Reykjavík', state: '', country: 'IS', lat: 64.1466, lon: -21.9426, offset: 0, mean: 5, season: 6, daily: 2, wet: 0.55, air: 1 },
  { name: 'Tromsø', state: '', country: 'NO', lat: 69.6492, lon: 18.9553, offset: 1, mean: 3, season: 8, daily: 1.5, wet: 0.55, air: 1 },
  { name: 'Cape Town', state: '', country: 'ZA', lat: -33.9249, lon: 18.4241, offset: 2, mean: 17, season: 4, daily: 5, wet: 0.2, air: 1 },
  { name: 'Nairobi', state: '', country: 'KE', lat: -1.2921, lon: 36.8219, offset: 3, mean: 19, season: 1.5, daily: 6, wet: 0.35, air: 2 },
  { name: 'Dubai', state: '', country: 'AE', lat: 25.2048, lon: 55.2708, offset: 4, mean: 28, season: 8, daily: 5, wet: 0.02, air: 3 },
  { name: 'Delhi', state: '', country: 'IN', lat: 28.6139, lon: 77.209, offset: 5.5, mean: 25, season: 10, daily: 7, wet: 0.05, air: 5 },
  { name: 'Mumbai', state: 'Maharashtra', country: 'IN', lat: 19.076, lon: 72.8777, offset: 5.5, mean: 27, season: 2.5, daily: 4, wet: 0.1, air: 4 },
  { name: 'Singapore', state: '', country: 'SG', lat: 1.3521, lon: 103.8198, offset: 8, mean: 27.5, season: 0.8, daily: 3, wet: 0.6, air: 2 },
  { name: 'Tokyo', state: '', country: 'JP', lat: 35.6762, lon: 139.6503, offset: 9, mean: 16, season: 10, daily: 4, wet: 0.3, air: 2 },
  { name: 'Sydney', state: 'New South Wales', country: 'AU', lat: -33.8688, lon: 151.2093, offset: 11, mean: 18, season: 5, daily: 4, wet: 0.3, air: 1 },
]

// What a search for something other than a town finds: landmarks and a postal code, as the
// OpenStreetMap search would return them.
export const LANDMARKS = [
  { name: 'CN Tower', town: 'Toronto', state: 'Ontario', country: 'CA', lat: 43.6426, lon: -79.3871 },
  { name: 'Eiffel Tower', town: 'Paris', state: 'Île-de-France', country: 'FR', lat: 48.8584, lon: 2.2945 },
  { name: 'Times Square', town: 'New York', state: 'New York', country: 'US', lat: 40.758, lon: -73.9855 },
  { name: 'N2L 3C5', town: 'Waterloo', state: 'Ontario', country: 'CA', lat: 43.4738, lon: -80.5275 },
]

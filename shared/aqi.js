// OpenWeather's air quality index runs from 1 to 5. These are its own names and its own table of
// pollutant concentrations for each level, copied from https://openweathermap.org/api/air-pollution
// (read on 19 November 2026). All concentrations are in µg/m³.

export const AQI_NAMES = { 1: 'Good', 2: 'Fair', 3: 'Moderate', 4: 'Poor', 5: 'Very poor' }

// For each pollutant, the concentration at which levels 2, 3, 4 and 5 begin.
// Below the first number the level is 1.
export const AQI_STEPS = {
  so2: [20, 80, 250, 350],
  no2: [40, 70, 150, 200],
  pm10: [20, 50, 100, 200],
  pm2_5: [10, 25, 50, 75],
  o3: [60, 100, 140, 180],
  co: [4400, 9400, 12400, 15400],
}

// The order the page lists them in, with the name each is known by.
export const POLLUTANTS = [
  { key: 'pm2_5', name: 'PM2.5', long: 'Fine particles' },
  { key: 'pm10', name: 'PM10', long: 'Coarse particles' },
  { key: 'o3', name: 'O₃', long: 'Ozone' },
  { key: 'no2', name: 'NO₂', long: 'Nitrogen dioxide' },
  { key: 'so2', name: 'SO₂', long: 'Sulphur dioxide' },
  { key: 'co', name: 'CO', long: 'Carbon monoxide' },
]

/** The level (1 to 5) one pollutant's concentration falls in, or null when it has no table or no reading. */
export function levelOf(key, value) {
  const steps = AQI_STEPS[key]
  if (!steps || typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null
  let level = 1
  for (const start of steps) if (value >= start) level += 1
  return level
}

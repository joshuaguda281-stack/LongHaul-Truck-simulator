export const COMPANIES = [
  { id: 'transnet', name: 'TransNet Global Logistics', city: 'Truckee / Nairobi', type: 'Freight & Machinery' },
  { id: 'apex', name: 'Apex Industrial Supply', city: 'Reno / Voi', type: 'Steel & Heavy Pipe' },
  { id: 'pacific', name: 'Pacific Timber & Paper', city: 'Newport / Mombasa', type: 'Timber & Lumber' },
  { id: 'savanna', name: 'Savanna Agro-Exports', city: 'Kayenta / Nakuru', type: 'Grain, Tea & Produce' },
  { id: 'rift', name: 'Rift Valley Mineral Co.', city: 'Bluff / Eldoret', type: 'Coffee & Farm Supplies' },
  { id: 'kilima', name: 'Kilima Freight Terminals', city: 'Namanga / Kampala', type: 'Consumer Goods' }
]

export const routes = [
  ['sierra', 'Sierra Nevada, USA', 'Truckee → Reno', 'Timber', 2414, 1250, 'I-80', 'sky', 12, 4, 18, 'Pacific Timber & Paper', 'Apex Industrial Supply'],
  ['desert', 'Monument Valley, USA', 'Kayenta → Bluff', 'Steel pipe', 3862, 2050, 'US 163', 'mesa', 7, 2, 24, 'Apex Industrial Supply', 'Rift Valley Mineral Co.'],
  ['coast', 'Oregon Coast, USA', 'Newport → Florence', 'Lumber', 5149, 2800, 'US 101', 'ocean', 19, 3, 16, 'Pacific Timber & Paper', 'TransNet Global Logistics'],
  ['kenya', 'Nairobi, Kenya', 'Nairobi → Voi', 'Machinery', 4800, 3200, 'A109', 'savanna', 10, 3, 21, 'TransNet Global Logistics', 'Apex Industrial Supply'],
  ['highlands', 'Great Rift Valley, Kenya', 'Nairobi → Nakuru', 'Tea', 5650, 3800, 'A104', 'rift', 17, 7, 14, 'TransNet Global Logistics', 'Savanna Agro-Exports'],
  ['tsavo', 'Tsavo, Kenya', 'Voi → Mombasa', 'Coffee', 4200, 2800, 'A109', 'savanna', 6, 2, 16, 'Apex Industrial Supply', 'Pacific Timber & Paper'],
  ['highlands', 'Western Kenya', 'Nakuru → Eldoret', 'Grain', 6050, 4100, 'A104', 'rift', 14, 6, 23, 'Savanna Agro-Exports', 'Rift Valley Mineral Co.'],
  ['kenya', 'Kilimanjaro, Tanzania', 'Namanga → Arusha', 'Farm supplies', 3750, 2500, 'T2', 'savanna', 9, 5, 17, 'Rift Valley Mineral Co.', 'Kilima Freight Terminals'],
  ['highlands', 'Eastern Uganda', 'Jinja → Kampala', 'Produce', 3400, 2300, 'A109', 'rift', 13, 4, 12, 'Savanna Agro-Exports', 'Kilima Freight Terminals']
]

export const lengthLabel = (index, meters) => index >= 3 ? `${(meters / 1000).toFixed(2)} km` : `${(meters / 1609).toFixed(2)} mi`

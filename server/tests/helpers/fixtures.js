export function buildLaunchPayload(overrides = {}) {
  const id = overrides.externalId || `ll2-${Math.random().toString(36).slice(2, 10)}`;
  return {
    externalId: id,
    name: 'Falcon 9 Block 5 | Starlink Group 10-1',
    slug: `falcon-9-starlink-${id}`,
    net: new Date(Date.now() + 24 * 60 * 60 * 1000),
    status: {
      id: 1,
      name: 'Go for Launch',
      abbrev: 'Go'
    },
    provider: {
      name: 'SpaceX',
      countryCode: 'US'
    },
    rocket: {
      name: 'Falcon 9 Block 5',
      family: 'Falcon'
    },
    mission: {
      name: 'Starlink Group 10-1',
      description: 'Batch of Falcon 9 communications satellites to low Earth orbit.',
      type: 'Communications',
      orbit: 'LEO'
    },
    pad: {
      name: 'SLC-40',
      locationName: 'Cape Canaveral SFS, FL, USA',
      latitude: 28.5618571,
      longitude: -80.577366
    },
    imageUrl: 'https://example.com/falcon9.jpg',
    webcastLive: false,
    vidUrls: [{ title: 'SpaceX Webcast', url: 'https://youtube.com/watch?v=test123' }],
    lastSyncedAt: new Date(),
    ...overrides
  };
}

export function buildApodPayload(overrides = {}) {
  return {
    date: '2026-12-09',
    title: 'Pillars of Creation in Infrared',
    explanation: 'A deep space infrared capture of star-forming pillars.',
    mediaType: 'image',
    url: 'https://apod.nasa.gov/apod/image/2612/pillars.jpg',
    hdUrl: 'https://apod.nasa.gov/apod/image/2612/pillars_hd.jpg',
    copyright: 'NASA, ESA, CSA',
    ...overrides
  };
}

export function buildSpaceWeatherPayload(overrides = {}) {
  return {
    timeTag: new Date('2026-12-09T12:00:00.000Z'),
    kpIndex: 4.33,
    estimatedKp: 4.33,
    stormLevel: 'Unsettled',
    auroraAlertTriggered: false,
    ...overrides
  };
}

export function buildNewsArticlePayload(overrides = {}) {
  const externalId = overrides.externalId ?? Math.floor(10000 + Math.random() * 90000);
  return {
    externalId,
    title: 'Falcon Heavy clears static fire test ahead of orbital mission',
    summary: 'SpaceX engineers completed a full-duration Falcon Heavy static fire.',
    url: `https://spacenews.com/article-${externalId}`,
    imageUrl: 'https://spacenews.com/image.jpg',
    newsSite: 'SpaceNews',
    publishedAt: new Date('2026-12-09T10:00:00.000Z'),
    linkedLaunchExternalIds: [],
    ...overrides
  };
}

export function buildPostPayload(authorId, overrides = {}) {
  return {
    author: authorId,
    postType: 'discussion',
    title: 'Falcon 9 booster landing telemetry discussion',
    body: 'Observing booster entry burn deceleration over the Atlantic recovery zone.',
    tags: ['spacex', 'falcon'],
    mediaUrls: [],
    ...overrides
  };
}

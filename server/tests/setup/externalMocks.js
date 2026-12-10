import { afterEach, vi } from 'vitest';

const hoistedExternal = vi.hoisted(() => ({
  fetchUpcomingLaunches: vi.fn(async () => []),
  fetchApod: vi.fn(async () => ({
    date: '2026-12-09',
    title: 'Mocked APOD',
    explanation: 'Mocked APOD explanation.',
    mediaType: 'image',
    url: 'https://apod.nasa.gov/apod/image/mock.jpg',
    hdUrl: 'https://apod.nasa.gov/apod/image/mock_hd.jpg',
    copyright: 'NASA'
  })),
  fetchDonkiSolarEvents: vi.fn(async () => []),
  fetchKpReadings: vi.fn(async () => []),
  fetchSolarFlares: vi.fn(async () => []),
  fetchIssPosition: vi.fn(async () => ({
    latitude: 28.5729,
    longitude: -80.649,
    timestamp: Math.floor(Date.now() / 1000),
    source: 'open-notify'
  })),
  verifyIdToken: vi.fn(async () => ({
    getPayload: () => ({
      sub: 'google-sub-default',
      email: 'googleuser@test.com',
      email_verified: true,
      name: 'Google Explorer',
      picture: 'https://example.com/avatar.png'
    })
  })),
  cloudinaryConfig: vi.fn(),
  cloudinarySignRequest: vi.fn(() => 'mocked_cloudinary_signature')
}));

export const mockExternal = hoistedExternal;

vi.mock('../../src/external/launchLibrary.client.js', () => ({
  fetchUpcomingLaunches: hoistedExternal.fetchUpcomingLaunches
}));

vi.mock('../../src/external/nasa.client.js', () => ({
  fetchApod: hoistedExternal.fetchApod,
  fetchDonkiSolarEvents: hoistedExternal.fetchDonkiSolarEvents
}));

vi.mock('../../src/external/noaaSwpc.client.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    deriveStormLevel: actual.deriveStormLevel,
    fetchKpReadings: hoistedExternal.fetchKpReadings,
    fetchSolarFlares: hoistedExternal.fetchSolarFlares
  };
});

vi.mock('../../src/external/orbital.client.js', () => ({
  fetchIssPosition: hoistedExternal.fetchIssPosition
}));

vi.mock('google-auth-library', () => {
  class OAuth2Client {
    verifyIdToken(...args) {
      return hoistedExternal.verifyIdToken(...args);
    }
  }
  return { OAuth2Client };
});

vi.mock('cloudinary', () => ({
  v2: {
    config: hoistedExternal.cloudinaryConfig,
    utils: {
      api_sign_request: hoistedExternal.cloudinarySignRequest
    }
  }
}));

afterEach(() => {
  mockExternal.fetchUpcomingLaunches.mockReset();
  mockExternal.fetchUpcomingLaunches.mockResolvedValue([]);

  mockExternal.fetchApod.mockReset();
  mockExternal.fetchApod.mockResolvedValue({
    date: '2026-12-09',
    title: 'Mocked APOD',
    explanation: 'Mocked APOD explanation.',
    mediaType: 'image',
    url: 'https://apod.nasa.gov/apod/image/mock.jpg',
    hdUrl: 'https://apod.nasa.gov/apod/image/mock_hd.jpg',
    copyright: 'NASA'
  });

  mockExternal.fetchDonkiSolarEvents.mockReset();
  mockExternal.fetchDonkiSolarEvents.mockResolvedValue([]);

  mockExternal.fetchKpReadings.mockReset();
  mockExternal.fetchKpReadings.mockResolvedValue([]);

  mockExternal.fetchSolarFlares.mockReset();
  mockExternal.fetchSolarFlares.mockResolvedValue([]);

  mockExternal.fetchIssPosition.mockReset();
  mockExternal.fetchIssPosition.mockImplementation(async () => ({
    latitude: 28.5729,
    longitude: -80.649,
    timestamp: Math.floor(Date.now() / 1000),
    source: 'open-notify'
  }));

  mockExternal.verifyIdToken.mockReset();
  mockExternal.verifyIdToken.mockImplementation(async () => ({
    getPayload: () => ({
      sub: 'google-sub-default',
      email: 'googleuser@test.com',
      email_verified: true,
      name: 'Google Explorer',
      picture: 'https://example.com/avatar.png'
    })
  }));

  mockExternal.cloudinarySignRequest.mockClear();
});

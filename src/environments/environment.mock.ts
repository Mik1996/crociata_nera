import { AppConfig } from '../app/core/config/app-config';

/** Demo configuration with mock data, no backend (`npm run start:mock`). */
export const environment: AppConfig = {
  production: false,
  useMockApi: true,
  backendBaseUrl: '/api/v1',
  clanTag: '#2J8JVVCLC',
  clanName: 'Crociata Nera',
  demoIdentity: true,
  mockLatencyMs: 500,
  statsWindow: 20,
};

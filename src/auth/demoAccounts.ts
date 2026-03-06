import { type DemoUser } from '../models/types';

// TODO: replace with a real auth provider (OAuth2, SAML, etc.) before production.
export const DEMO_ACCOUNTS: DemoUser[] = [
  {
    id: 'user-001',
    username: 'john.smith',
    password: 'pass123',
    displayName: 'John Smith',
    role: 'Technician',
  },
  {
    id: 'user-002',
    username: 'sarah.johnson',
    password: 'pass123',
    displayName: 'Sarah Johnson',
    role: 'Supervisor',
  },
  {
    id: 'user-003',
    username: 'mike.davis',
    password: 'pass123',
    displayName: 'Mike Davis',
    role: 'Technician',
  },
  {
    id: 'user-004',
    username: 'admin',
    password: 'admin123',
    displayName: 'System Admin',
    role: 'Admin',
  },
];

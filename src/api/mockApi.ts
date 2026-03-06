import { type WorkOrderStatus, type WorkOrderPriority } from '../models/types';

const MIN_LATENCY_MS = 300;
const MAX_LATENCY_MS = 1_200;
const SERVER_FAILURE_RATE = 0.1;

function randomDelay(): Promise<void> {
  const ms =
    Math.floor(Math.random() * (MAX_LATENCY_MS - MIN_LATENCY_MS)) + MIN_LATENCY_MS;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function maybeThrowServerError(): void {
  if (Math.random() < SERVER_FAILURE_RATE) {
    const err = new Error('Internal Server Error');
    (err as any).statusCode = 500;
    throw err;
  }
}


export interface ServerWorkOrder {
  id: string;
  title: string;
  description: string;
  notes: string;
  status: WorkOrderStatus;
  assignedTo: string;
  location: string;
  priority: WorkOrderPriority;
  createdAt: string;
  serverUpdatedAt: string;
  isDeleted?: boolean;
}

const serverStore = new Map<string, ServerWorkOrder>();

const SEED: ServerWorkOrder[] = [
  {
    id: 'seed-wo-001',
    title: 'Inspect Generator Unit A',
    description: 'Annual inspection of primary generator. Check oil, belts, and coolant.',
    notes: '',
    status: 'PENDING',
    assignedTo: 'john.smith',
    location: 'Building A – Basement',
    priority: 'HIGH',
    createdAt: '2026-01-10T08:00:00.000Z',
    serverUpdatedAt: '2026-01-10T08:00:00.000Z',
  },
  {
    id: 'seed-wo-002',
    title: 'Replace Air Filter – Unit 7',
    description: 'Monthly air filter replacement for HVAC unit 7.',
    notes: 'Use HEPA filters from supply room shelf B-3.',
    status: 'IN_PROGRESS',
    assignedTo: 'mike.davis',
    location: 'Floor 2 – HVAC Room',
    priority: 'MEDIUM',
    createdAt: '2026-01-12T09:30:00.000Z',
    serverUpdatedAt: '2026-01-12T09:30:00.000Z',
  },
  {
    id: 'seed-wo-003',
    title: 'Fix Electrical Panel Breaker 12C',
    description: 'Breaker 12C keeps tripping under load. Possible short in line C.',
    notes: 'Electrician contacted; parts on order ETA Friday.',
    status: 'PENDING',
    assignedTo: 'sarah.johnson',
    location: 'Building C – Electrical Room',
    priority: 'HIGH',
    createdAt: '2026-01-14T11:00:00.000Z',
    serverUpdatedAt: '2026-01-14T11:00:00.000Z',
  },
  {
    id: 'seed-wo-004',
    title: 'Roof Drain Inspection',
    description: 'Clear debris from all 6 roof drains before rainy season.',
    notes: '',
    status: 'COMPLETED',
    assignedTo: 'mike.davis',
    location: 'Main Building – Rooftop',
    priority: 'LOW',
    createdAt: '2026-01-08T07:00:00.000Z',
    serverUpdatedAt: '2026-01-09T15:30:00.000Z',
  },
];

for (const wo of SEED) {
  serverStore.set(wo.id, wo);
}

export const MockAPI = {
  async getWorkOrders(): Promise<ServerWorkOrder[]> {
    await randomDelay();
    maybeThrowServerError();
    return Array.from(serverStore.values()).filter((wo) => !wo.isDeleted);
  },

  async createWorkOrder(
    data: Omit<ServerWorkOrder, 'serverUpdatedAt'>,
  ): Promise<ServerWorkOrder> {
    await randomDelay();
    maybeThrowServerError();
    const record: ServerWorkOrder = {
      ...data,
      serverUpdatedAt: new Date().toISOString(),
    };
    serverStore.set(record.id, record);
    return record;
  },

  async updateWorkOrder(
    id: string,
    patch: Partial<ServerWorkOrder>,
  ): Promise<ServerWorkOrder> {
    await randomDelay();
    maybeThrowServerError();
    const existing = serverStore.get(id);
    if (!existing) {
      const err = new Error('Not Found');
      (err as any).statusCode = 404;
      throw err;
    }
    const updated: ServerWorkOrder = {
      ...existing,
      ...patch,
      id, // immutable
      serverUpdatedAt: new Date().toISOString(),
    };
    serverStore.set(id, updated);
    return updated;
  },

  async deleteWorkOrder(id: string): Promise<void> {
    await randomDelay();
    maybeThrowServerError();
    serverStore.delete(id);
  },
};

import { teardown } from './test-setup';

export default async function globalTeardown(): Promise<void> {
  await teardown();
}

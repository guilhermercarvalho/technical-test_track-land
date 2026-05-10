import { setup } from './test-setup';

export default async function globalSetup(): Promise<void> {
  await setup();
}

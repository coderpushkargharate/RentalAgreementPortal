import { MongoMemoryServer } from 'mongodb-memory-server';

// One real MongoDB (7.0) for the whole test run. Each test file uses its own database.
let server: MongoMemoryServer | undefined;

export async function setup() {
  server = await MongoMemoryServer.create();
  process.env.TEST_MONGO_URI = server.getUri();
}

export async function teardown() {
  await server?.stop();
}

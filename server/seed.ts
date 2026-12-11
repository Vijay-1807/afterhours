import { seedDatabase } from './seed-data.ts';

await seedDatabase(process.argv.includes('--hosted'));

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

console.log('Clearing all duplicate clusters...');

await prisma.duplicateCluster.deleteMany({});

const count = await prisma.duplicateCluster.count();
console.log('✓ Done! Remaining clusters:', count);

await prisma.$disconnect();

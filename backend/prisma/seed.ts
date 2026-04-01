import { PrismaClient, UserRole, UserStatus } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  await prisma.user.upsert({
    where: { email: 'editor@example.com' },
    update: {
      displayName: 'Default Editor',
      role: UserRole.EDITOR,
      status: UserStatus.ACTIVE,
    },
    create: {
      id: '00000000-0000-0000-0000-000000000001',
      email: 'editor@example.com',
      displayName: 'Default Editor',
      role: UserRole.EDITOR,
      status: UserStatus.ACTIVE,
    },
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

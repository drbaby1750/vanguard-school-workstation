import { PrismaClient } from '@prisma/client';

function createPrismaClient() {
  const base = new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
    transactionOptions: {
      maxWait: 15000,
      timeout: 30000,
    },
  });

  return base.$extends({
    query: {
      $allModels: {
        async $allOperations(params) {
          const { args, query } = params;
          const isInsideTransaction = Boolean(
            (params as unknown as { __internalParams?: { transaction?: unknown } })
              .__internalParams?.transaction
          );
          if (isInsideTransaction) {
            return query(args);
          }

          const maxAttempts = 3;
          for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
              return await query(args);
            } catch (err: unknown) {
              const code = (err as { code?: string })?.code;
              const msg = (err as { message?: string })?.message ?? '';
              const isTransientConnection =
                code === 'P1017' ||
                code === 'P1001' ||
                code === 'P1002' ||
                code === 'P2024' ||
                msg.includes('closed the connection') ||
                msg.includes('ConnectionReset') ||
                msg.includes('10054') ||
                msg.includes("Can't reach database server");

              if (isTransientConnection && attempt < maxAttempts) {
                await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
                continue;
              }
              throw err;
            }
          }
          return query(args);
        },
      },
    },
  });
}

type ExtendedPrismaClient = ReturnType<typeof createPrismaClient>;

const globalForPrisma = globalThis as unknown as {
  prisma: ExtendedPrismaClient | undefined;
};

export const prisma: ExtendedPrismaClient =
  globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

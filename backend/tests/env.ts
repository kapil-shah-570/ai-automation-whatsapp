process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI ?? 'mongodb://localhost:27017/aba_test';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15';
process.env.RUN_WORKERS_IN_API = 'false';
// Most tests need accounts that work at once; signup-approval.test.ts turns this on.
process.env.SIGNUP_APPROVAL = 'false';
// Test addresses use made-up domains; email-health.test.ts turns this on with its own answers.
process.env.EMAIL_CHECK_DNS = 'false';
process.env.REFRESH_TOKEN_TTL_DAYS = '7';
// Throwaway secrets, so the tests also run where there is no .env (CI, a fresh clone).
process.env.JWT_ACCESS_SECRET = 'test-only-access-secret-0123456789abcdef';
process.env.JWT_REFRESH_SECRET = 'test-only-refresh-secret-0123456789abcdef';
process.env.ENCRYPTION_KEY = '0123456789abcdef'.repeat(4);
// Tests connect their own (fake) AI keys: platform keys from the developer's .env must not leak in.
process.env.OPENAI_API_KEY = '';
process.env.GEMINI_API_KEY = '';
process.env.META_AI_API_KEY = '';
process.env.XAI_API_KEY = '';
// Tests never send real email through the developer's mail server.
process.env.SMTP_HOST = '';
process.env.GOOGLE_CLIENT_ID = '';
process.env.GOOGLE_CLIENT_SECRET = '';

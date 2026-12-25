process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI ?? 'mongodb://localhost:27017/aba_test';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15';
process.env.RUN_WORKERS_IN_API = 'false';
// Tests connect their own (fake) AI keys: platform keys from the developer's .env must not leak in.
process.env.OPENAI_API_KEY = '';
process.env.GEMINI_API_KEY = '';
process.env.META_AI_API_KEY = '';
// Tests never send real email through the developer's mail server.
process.env.SMTP_HOST = '';
process.env.GOOGLE_CLIENT_ID = '';
process.env.GOOGLE_CLIENT_SECRET = '';

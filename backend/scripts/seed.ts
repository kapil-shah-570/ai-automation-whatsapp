/**
 * Bootstrap script.
 *
 *   npm run seed            → creates the first organization + admin (from SEED_* env vars) if none exists
 *   npm run seed -- --demo  → additionally adds clearly-labelled demo customers (tag "demo", source "demo_seed")
 *                             and the five workflow templates as drafts. Refused in production.
 *
 * It never sends messages and never marks demo customers as opted in.
 */
import { env, isProd } from '../src/config/env';
import { connectMongo, disconnectMongo } from '../src/database/mongo';
import { closeRedis } from '../src/database/redis';
import { register } from '../src/modules/auth/auth.service';
import { UserModel } from '../src/modules/users/user.model';
import { CustomerModel } from '../src/modules/customers/customer.model';
import { useTemplate } from '../src/modules/automation/automation.service';
import { WORKFLOW_TEMPLATES } from '../src/modules/automation/workflow-templates';
import { closeQueues } from '../src/queue/queues';
import { closeBullConnections } from '../src/queue/connection';

const demo = process.argv.includes('--demo');

const main = async () => {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  const orgName = process.env.SEED_ORG_NAME ?? 'My Business';
  if (!email || !password) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (password: 10+ chars, upper, lower, digit).');
  if (demo && isProd) throw new Error('--demo is not allowed when NODE_ENV=production');

  await connectMongo();
  let admin = await UserModel.findOne({ email: email.toLowerCase() }).lean();
  if (admin) {
    console.log(`Admin ${email} already exists — skipping account creation.`);
  } else {
    const r = await register({ organizationName: orgName, fullName: 'Administrator', email: email.toLowerCase(), password }, { ip: 'seed-script', userAgent: 'seed-script' });
    admin = await UserModel.findById(r.user.id).lean();
    console.log(`Created organization "${orgName}" and admin ${email} (${admin!.role}). MULTI_TENANT=${env.MULTI_TENANT}`);
  }
  const orgId = String(admin!.organizationId);

  if (demo) {
    const people = [
      ['Aarav Sharma', '+9779801000001', 'aarav.demo@example.com', 'NP', 'qualified'],
      ['Sita Gurung', '+9779801000002', 'sita.demo@example.com', 'NP', 'new'],
      ['Liam Carter', '+14155550101', 'liam.demo@example.com', 'US', 'contacted'],
      ['Priya Patel', '+447700900101', 'priya.demo@example.com', 'GB', 'customer'],
      ['Mateo García', '+34600000101', 'mateo.demo@example.com', 'ES', 'proposal'],
    ] as const;
    let created = 0;
    for (const [fullName, phone, mail, country, leadStatus] of people) {
      const exists = await CustomerModel.exists({ organizationId: orgId, $or: [{ phone }, { email: mail }] });
      if (exists) continue;
      await CustomerModel.create({ organizationId: orgId, fullName, phone, email: mail, country, leadStatus, source: 'demo_seed', tags: ['demo'], createdBy: admin!._id });
      created++;
    }
    console.log(`Demo customers added: ${created} (tagged "demo", consent unknown — they will not be messaged).`);
    for (const t of WORKFLOW_TEMPLATES) {
      await useTemplate(orgId, String(admin!._id), t.key);
    }
    console.log(`Workflow templates A–E created as drafts (not active).`);
  }
};

main()
  .then(() => console.log('Seed complete.'))
  .catch((err) => { console.error('Seed failed:', (err as Error).message); process.exitCode = 1; })
  .finally(async () => {
    await closeQueues().catch(() => undefined);
    await closeBullConnections().catch(() => undefined);
    await closeRedis().catch(() => undefined);
    await disconnectMongo().catch(() => undefined);
  });

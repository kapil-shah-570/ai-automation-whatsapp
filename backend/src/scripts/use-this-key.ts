import { connectMongo, disconnectMongo } from '../database/mongo';
import { useThisKey } from '../modules/integrations/key-guard';

/** npm run key:use-this. Only when the old ENCRYPTION_KEY is lost: other servers with the old key stop using connections. */
const main = async () => {
  await connectMongo();
  const { enterAgain } = await useThisKey();
  console.log('This ENCRYPTION_KEY is now the one for this database. Restart every server, all with this key.');
  console.log(enterAgain.length ? `Enter these passwords again on the Connections page:\n- ${enterAgain.join('\n- ')}` : 'Every saved connection can be read.');
  await disconnectMongo();
};
main().catch((err) => { console.error(err instanceof Error ? err.message : err); process.exit(1); });

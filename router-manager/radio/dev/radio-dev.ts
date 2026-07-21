import '../../api-manager';                  // ← FIRST: forces CONSTANT/utilities to init before orthanc-client
import { inspect } from 'util';
import { initDb } from '../../db-manager/knex';
import { loggerService } from '../../utilities';
import { startRadioPolling } from '../radio-polling';

process.on('unhandledRejection', (e) => loggerService.error(`unhandledRejection: ${inspect(e)}`));
process.on('uncaughtException', (e) => loggerService.error(`uncaughtException: ${inspect(e)}`));

async function main() {
  await initDb();                           
  startRadioPolling();
}
main().catch((e) => { loggerService.error(inspect(e)); process.exit(1); });

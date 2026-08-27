/**
 * @file  vendor-api-dev.ts
 * @description Standalone harness for the VENDOR_API order-in flow.
 *
 * Usage (each step gates the next):
 *   npx tsx router-manager/vendor-api-manager/dev/vendor-api-dev.ts --login
 *   npx tsx router-manager/vendor-api-manager/dev/vendor-api-dev.ts --raw [US,CT] [fromISO] [toISO]
 *   npx tsx router-manager/vendor-api-manager/dev/vendor-api-dev.ts --dry-run [modality]
 *   npx tsx router-manager/vendor-api-manager/dev/vendor-api-dev.ts --poll
 */
import '../../api-manager'; // FIRST: breaks the utilities <-> api-manager import cycle
import { inspect } from 'util';
import { initDb } from '../../db-manager/knex';
import { loggerService } from '../../utilities';
import { fetchWorkList } from '../vendor-api-client';
import { getVendor } from '../vendors';
import { buildModalityFilter, getVendorApiSources, pollVendor } from '../services/vendor-order.service';
import VendorOrderQueue from '../workers/vendor-order-queue';

process.on('unhandledRejection', (e) => loggerService.error(`unhandledRejection: ${inspect(e)}`));
process.on('uncaughtException', (e) => loggerService.error(`uncaughtException: ${inspect(e)}`));

function pad(date: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}

async function main() {
    const mode = process.argv[2] ?? '--dry-run';
    const sources = getVendorApiSources();
    if (!sources.length) {
        console.error('No VENDOR_API source configured in ~/.spark-dicom-router/config.json');
        process.exit(1);
    }
    const source = sources[0];
    const vendor = getVendor(source.VENDOR);
    console.log(`vendor=${source.VENDOR} source=${source.UNIQUE_SOURCE_ID} base=${source.BASE_URL}`);

    // One combined call covers every modality — a single bare modality now returns
    // zero rows with no error. Pass a comma list to narrow it: `--raw US,CT`.
    const requested = process.argv[3] ? process.argv[3].split(',') : (source.MODALITIES ?? []);
    const modality = buildModalityFilter(requested);
    const from = process.argv[4] ? new Date(process.argv[4]) : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const to = process.argv[5] ? new Date(process.argv[5]) : new Date();

    if (mode === '--login') {
        // fetchWorkList triggers login internally; an empty window keeps it cheap.
        await fetchWorkList(source, modality, pad(to), pad(to));
        console.log('LOGIN OK — a token was obtained and accepted.');
        return;
    }

    if (mode === '--raw') {
        const rows = await fetchWorkList(source, modality, pad(from), pad(to));
        console.log(`${rows.length} row(s) for modalityName=${modality} ${pad(from)}..${pad(to)}`);
        console.log(JSON.stringify(rows.slice(0, 3), null, 2));
        return;
    }

    if (mode === '--dry-run') {
        const rows = await fetchWorkList(source, modality, pad(from), pad(to));
        console.log(`${rows.length} row(s); mapping without touching the DB or backend\n`);
        for (const row of rows.slice(0, 5)) {
            const mapped = vendor?.mapRow(row, { source: source.UNIQUE_SOURCE_ID, modalityName: modality });
            console.log(JSON.stringify(mapped, null, 2));
        }
        return;
    }

    if (mode === '--poll') {
        await initDb();
        await VendorOrderQueue.initialize();
        await pollVendor(source);
        console.log('poll done — waiting 30s for the queue to drain...');
        await new Promise((r) => setTimeout(r, 30_000));
        return;
    }

    console.error(`unknown mode ${mode}`);
    process.exit(1);
}

main()
    .then(() => process.exit(0))
    .catch((e) => {
        loggerService.error(inspect(e));
        process.exit(1);
    });

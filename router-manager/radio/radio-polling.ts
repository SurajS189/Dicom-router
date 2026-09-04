import { inspect } from 'util';
import { queryRisStudies, dropPool, POLL_INTERVAL_MS } from './radio-client';
import { mapRisRow } from './radio-mapper.util';
import { WorklistService } from '../db-manager/services';
import { loggerService } from '../utilities';

let lastSeen = '0';
let isPolling = false;

function hasMandatory(row: any): boolean {
    return !!(row.VisitId && row.PatientName && row.Mobile && row.ProcedureName && row.StudyDate);
}

async function pollOnce(): Promise<void> {
    if (isPolling) return;
    isPolling = true;
    try {
        const rows = await queryRisStudies(lastSeen);
        if (rows.length === 0) return;

        let advanceTo = lastSeen;
        let pushed = 0;
        for (const row of rows) {
            if (!hasMandatory(row)) {
                loggerService.warn(`RADIO: skipping row missing mandatory field(s); visit=${row.VisitId}`);
                // advance past it so a permanently-invalid row can't wedge the watermark forever
                advanceTo = row.VisitId;
                continue;
            }
            try {
                await WorklistService.createAndStoreServiceRequest(mapRisRow(row));
                advanceTo = row.VisitId;
                pushed++;
            } catch (err) {
                const detail = (err as any)?.response?.data ?? err;
                loggerService.error(`RADIO: push failed at visit=${row.VisitId}; will retry next poll: ${inspect(detail, { depth: 6 })}`);
                break;
            }
        }
        lastSeen = advanceTo;
        if (pushed) loggerService.info(`RADIO: pushed ${pushed}/${rows.length} record(s); watermark=${lastSeen}`);
    } catch (err) {
        dropPool();
        loggerService.error(`RADIO poll failed: ${inspect(err)}`);
    } finally {
        isPolling = false;
    }
}

export function startRadioPolling(): void {
    loggerService.info('RADIO poller started');
    pollOnce();
    setInterval(pollOnce, POLL_INTERVAL_MS);
}

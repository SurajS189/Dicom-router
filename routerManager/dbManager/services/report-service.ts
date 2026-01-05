/**
 * @file [report-service.ts]
 * @description Handles business logic for fetching reports and queuing them for processing.
 * @author Quest-Global
 */

import { inspect } from 'util';
import { ReportClient, WorklistClient } from '../../apiManager';
import { CONSTANT, loggerService } from '../../utilities';
import { ReportIntervalRepository } from '../repository';
import { reportProcessingQueue } from '../../reportsManager/queues/retrive-reports.queue';
import { ENVIRONMENT } from '../../configurationManager';
import { ReportsResponsePayload } from '../../modelsManager/report-payload.modal';
import { WorklistModel } from '../../modelsManager';
import { formatForApi } from '../../utilities/report-util';

class ReportService {
    async fetchReports(): Promise<void> {
        try {
            loggerService.info('ReportService.fetchReports called.');

            const intervalName = ENVIRONMENT.REPORT_FETCH_INTERVAL_NAME ?? 'reports';
            const intervalRow = await ReportIntervalRepository.getByIntervalName(intervalName);

            let fromDate: string;

            if (!intervalRow) {
                // No row found → create one with lastFetched = 1 day old
                const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
                fromDate = oneDayAgo.toISOString();

                await ReportIntervalRepository.insertOrUpdateInterval(intervalName, fromDate);
                loggerService.info(`ReportService: No interval row found, created new with last_fetched_at = ${fromDate}`);
            } else {
                // Use existing last_fetched_at
                fromDate = new Date(intervalRow.last_fetched_at).toISOString();
                loggerService.info(`ReportService: Using existing last_fetched_at: ${fromDate}`);
            }

            // Current time minus 10 seconds to avoid race conditions
            const toDate = new Date(Date.now() - 10 * 1000).toISOString();

            const fromDateQuery = formatForApi(fromDate);
            const toDateQuery = formatForApi(toDate);

            // Fetch reports using fromDate/toDate
            const response = await ReportClient.getReports(fromDateQuery, toDateQuery);
            const convertedReports: ReportsResponsePayload = Array.isArray(response) ? response : [];
            loggerService.warn(`ReportService: Fetched ${convertedReports.length} reports from ${fromDateQuery} to ${toDateQuery}.`);
            // enqueue each report
            let queuedCount = 0;
            if (Array.isArray(convertedReports) && convertedReports.length > 0) {
                for (const report of convertedReports) {
                    loggerService.info(`ReportService: ReportId=${report.id}, ` + `VersionUpdatedAt=${report.reports?.[0]?.versions?.[0]?.updatedAt}`);
                    const modality = report.modality?.toUpperCase() ?? '';
                    const priority = modality.includes('US') ? 2 : 0;
                    if (report.transferStatus == null || report.transferStatus === '' || report.transferStatus === CONSTANT.REPORTS.TRANSFER_STATUS.NA) {
                        await reportProcessingQueue.enqueue(report, priority);
                        queuedCount++;
                        loggerService.info(`Queued ${report.id} for processing with priority ${priority}.`);

                        const worklistUpdatePayload: WorklistModel = {
                            transferStatus: CONSTANT.REPORTS.TRANSFER_STATUS.PENDING,
                        };

                        await WorklistClient.updateWorklistById(report.id ?? '', worklistUpdatePayload);
                    }
                }
                loggerService.info(`Queued ${queuedCount} reports for processing.`);
            }

            // Update last fetch time to toDate
            await ReportIntervalRepository.updateLastFetchedAt(intervalName, toDate);

            return;
        } catch (error) {
            loggerService.error(`ReportService.fetchReports Error: ${inspect(error)}`);
            throw error;
        }
    }
}
export default new ReportService();

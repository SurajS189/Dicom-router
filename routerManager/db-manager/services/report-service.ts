/**
 * @file [report-service.ts]
 * @description Handles business logic for fetching reports and queuing them for processing.
 * @author Quest-Global
 */

import { inspect } from 'util';
import { ReportClient, WorklistClient } from '../../api-manager';
import { CONSTANT, loggerService } from '../../utilities';
import { ReportIntervalRepository } from '../repository';
import { reportProcessingQueue } from '../../reports-manager/queues/retrieve-reports.queue';
import { ENVIRONMENT } from '../../configuration-manager';
import { ReportsResponsePayload } from '../../models-manager/report-payload.modal';
import { WorklistUpdateModel } from '../../models-manager/worklist.model';

class ReportService {
    async fetchReports(): Promise<void> {
        try {
            loggerService.info('ReportService.fetchReports called.');

            const intervalName = ENVIRONMENT.REPORT_FETCH_INTERVAL_NAME ?? 'reports';
            const intervalRow = await ReportIntervalRepository.getByIntervalName(intervalName);

            let fromDate: string;
            const now = new Date();
            const defaultFetchStartDate = new Date(now.getTime() - CONSTANT.REPORTS.REPORTS_FETCH_DEFAULT_LOOKBACK_HOURS * 60 * 60 * 1000);
            const maxFetchLookbackDate = new Date(now.getTime() - CONSTANT.REPORTS.REPORTS_FETCH_MAX_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);

            if (!intervalRow) {
                // No row found → create one with lastFetched = defaultFetchStartDate
                fromDate = defaultFetchStartDate.toISOString();

                await ReportIntervalRepository.insertOrUpdateInterval(intervalName, fromDate);
                loggerService.info(`ReportService: No interval row found, created new with last_fetched_at = ${fromDate}`);
            } else {
                // Use existing last_fetched_at
                const lastFetched = new Date(intervalRow.last_fetched_at);
                if (isNaN(lastFetched.getTime())) {
                    // Fallback safety if DB contains invalid timestamp
                    fromDate = defaultFetchStartDate.toISOString();
                    loggerService.warn(`ReportService: Invalid last_fetched_at in DB (${intervalRow.last_fetched_at}), defaulting to ${fromDate}`);
                }else{
                    // Clamp between [maxFetchLookbackDate, now]
                    const effectiveDate = lastFetched < maxFetchLookbackDate ? maxFetchLookbackDate : lastFetched > now ? now : lastFetched;
                    fromDate = effectiveDate.toISOString();
                    loggerService.info(`ReportService: Using existing last_fetched_at from DB: ${intervalRow.last_fetched_at}, effective fromDate: ${fromDate}`);
                }
            }

            // Current time minus 10 seconds to avoid race conditions
            const toDate = new Date(now.getTime() - 10 * 1000).toISOString();

            // Fetch reports using fromDate/toDate
            const response = await ReportClient.getReports(fromDate, toDate);
            const convertedReports: ReportsResponsePayload = Array.isArray(response) ? response : [];
            loggerService.warn(`ReportService: Fetched ${convertedReports.length} reports from ${fromDate} to ${toDate}.`);
            // enqueue each report
            if (Array.isArray(convertedReports) && convertedReports.length > 0) {
                for (const report of convertedReports) {
                    loggerService.info(`ReportService: ReportId=${report.id}, ` + `VersionUpdatedAt=${report.reports?.[0]?.versions?.[0]?.updatedAt}`);
                    const modality = report.modality?.toUpperCase() ?? '';
                    const priority = modality.includes('US') ? 2 : 0;
                    if (typeof report.source !== 'string' || report.source.trim() === '') {
                        report.source = ENVIRONMENT.REPORT_DEFAULT_SOURCE;
                    }
                    await reportProcessingQueue.enqueue(report, priority);
                    loggerService.info(`Queued ${report.id} for processing with priority ${priority}.`);

                    const worklistUpdatePayload: WorklistUpdateModel = {
                        transferStatus: CONSTANT.REPORTS.TRANSFER_STATUS.PENDING,
                    };

                    await WorklistClient.updateWorklistById(report.id ?? '', worklistUpdatePayload);
                }
                loggerService.info(`Queued ${convertedReports.length} reports for processing.`);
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

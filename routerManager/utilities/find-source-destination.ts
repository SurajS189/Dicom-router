/**
 * @file  find-source-destinations.ts
 * @description Utility function to find a source by type and associated match field, and return its destinations.
 * @author Quest-Global
 */

import { ENVIRONMENT } from '../configurationManager';
import { ConfigurationDestination, ConfigurationSource } from '../modelsManager/configuration-service.model';

export function findSourceAndDestinations(type: string, value: string): { source: ConfigurationSource; destinations: ConfigurationDestination[] } | null {
    const config = ENVIRONMENT.CONFIGURATION_SERVICE;

    if (!config?.SOURCES || !config?.DESTINATIONS) {
        return null;
    }

    const { SOURCES, DESTINATIONS } = config;

    const source = SOURCES.find((src: ConfigurationSource) => {
        switch (src.TYPE) {
            case 'HL7':
                return src.SENDING_APPLICATION === value;

            case 'FHIR':
                return src.META_SOURCE_DETAIL === value;

            case 'DICOM_NODE':
                return src.AE_TITLE === value;

            default:
                return false;
        }
    });

    if (!source) {
        return null;
    }

    if (!source.FORWARD_IDS || !Array.isArray(source.FORWARD_IDS)) {
        return {
            source,
            destinations: [],
        };
    }

    const destinations: ConfigurationDestination[] = source.FORWARD_IDS.map((destId: string) => DESTINATIONS.find((d: any) => d.DEST_ID === destId)).filter(
        (d): d is ConfigurationDestination => d !== undefined,
    );

    return {
        source,
        destinations,
    };
}

export function findSourceAndDestinationsById(uniqueSourceId: string): { source: ConfigurationSource; destinations: ConfigurationDestination[] } | null {
    const config = ENVIRONMENT.CONFIGURATION_SERVICE;

    if (!config?.SOURCES || !config?.DESTINATIONS) {
        return null;
    }

    const { SOURCES, DESTINATIONS } = config;

    // Find source by its UNIQUE_SOURCE_ID
    const source = SOURCES.find((src: ConfigurationSource) => src.UNIQUE_SOURCE_ID === uniqueSourceId);

    if (!source) {
        return null;
    }

    // If no forward destinations, return empty destinations array
    if (!source.FORWARD_IDS || !Array.isArray(source.FORWARD_IDS)) {
        return {
            source,
            destinations: [],
        };
    }

    // Resolve destination objects
    const destinations: ConfigurationDestination[] = source.FORWARD_IDS.map((destId: string) => DESTINATIONS.find((d) => d.DEST_ID === destId)).filter(
        (d): d is ConfigurationDestination => d !== undefined,
    );

    return {
        source,
        destinations,
    };
}

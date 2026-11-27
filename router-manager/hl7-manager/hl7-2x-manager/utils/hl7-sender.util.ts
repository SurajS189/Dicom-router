/**
 * @file hl7-sender.util.ts
 * @description Allow-list check for HL7 senders (VAPT Nov-26 R-06, R1-5813). A sender is allowed only if an HL7 source in
 *              CONFIGURATION_SERVICE has the same SENDING_APPLICATION and SENDING_FACILITY.
 */

export function isConfiguredHl7Sender(sources: any[], sendingApp: string, sendingFacility: string): boolean {
    return sources.some((src: any) => src.TYPE === 'HL7' && src.SENDING_APPLICATION === sendingApp && src.SENDING_FACILITY === sendingFacility);
}
